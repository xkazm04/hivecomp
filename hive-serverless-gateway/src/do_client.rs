//! DO Gradient AI (fal-ai) HTTP client.
//!
//! Handles the fal-ai queue pattern: submit -> poll -> get result.
//! Includes rate limiting via token bucket and retry with backoff.

use std::sync::Arc;
use std::time::Duration;

use reqwest::Client;
use tokio::sync::Semaphore;
use tokio::time::sleep;
use tracing::{debug, error, info, warn};

use crate::model_mapping::{FalImage, FalQueueResponse, FalQueueStatus, FalRequestParams, FalResponse};
use crate::url_safety::UrlSafetyPolicy;

/// Error codes mapped from DO API failures.
#[derive(Debug, Clone, Copy)]
pub enum DoErrorCode {
    /// 400 Bad Request from DO API
    BadRequest = 4001,
    /// 401 Unauthorized (invalid API key)
    Unauthorized = 4002,
    /// 429 Rate Limited
    RateLimited = 4004,
    /// 500+ Server Error
    ServerError = 4005,
    /// Timeout waiting for result
    Timeout = 4006,
}

impl std::fmt::Display for DoErrorCode {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", *self as u32)
    }
}

/// Error from the DO API client.
#[derive(Debug)]
pub struct DoError {
    pub code: DoErrorCode,
    pub message: String,
}

impl std::fmt::Display for DoError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "[{}] {}", self.code, self.message)
    }
}

impl std::error::Error for DoError {}

/// Client for DO Gradient AI (fal-ai) inference API.
pub struct DoClient {
    http: Client,
    api_key: String,
    concurrency_semaphore: Arc<Semaphore>,
    rate_limiter: Arc<TokenBucketLimiter>,
}

impl DoClient {
    /// Create a new DO API client.
    pub fn new(api_key: String, max_concurrent: usize, rate_limit_rpm: u32) -> Self {
        let http = Client::builder()
            .timeout(Duration::from_secs(120))
            .build()
            .expect("Failed to build HTTP client");

        Self {
            http,
            api_key,
            concurrency_semaphore: Arc::new(Semaphore::new(max_concurrent)),
            rate_limiter: Arc::new(TokenBucketLimiter::new(rate_limit_rpm)),
        }
    }

    /// Submit an inference request and wait for the result.
    ///
    /// This handles the full fal-ai queue lifecycle:
    /// 1. Submit request to queue
    /// 2. Poll for completion
    /// 3. Fetch and return the result image
    pub async fn generate_image(
        &self,
        fal_model_id: &str,
        params: &FalRequestParams,
    ) -> Result<Vec<u8>, DoError> {
        // Acquire concurrency permit
        let _permit = self.concurrency_semaphore.acquire().await
            .map_err(|_| DoError {
                code: DoErrorCode::ServerError,
                message: "Concurrency semaphore closed".to_string(),
            })?;

        // Wait for rate limit token
        self.rate_limiter.acquire().await;

        info!(model = fal_model_id, "Submitting inference request to fal-ai");

        // Submit to fal-ai queue
        let queue_url = format!("https://queue.fal.run/{}", fal_model_id);
        let response = self.submit_with_retry(&queue_url, params, 3).await?;

        // Poll for completion
        let result_url = self.poll_until_complete(&response.status_url).await?;

        // Fetch the result
        let images = self.fetch_result(&result_url).await?;

        if images.is_empty() {
            return Err(DoError {
                code: DoErrorCode::ServerError,
                message: "No images returned from fal-ai".to_string(),
            });
        }

        // Download the first image
        let image_bytes = self.download_image(&images[0].url).await?;

        info!(
            model = fal_model_id,
            bytes = image_bytes.len(),
            "Inference complete"
        );

        Ok(image_bytes)
    }

    /// Submit request with retry logic for 429/5xx errors.
    async fn submit_with_retry(
        &self,
        url: &str,
        params: &FalRequestParams,
        max_retries: u32,
    ) -> Result<FalQueueResponse, DoError> {
        let mut last_error = None;

        for attempt in 0..=max_retries {
            if attempt > 0 {
                let delay = Duration::from_secs(2u64.pow(attempt));
                warn!(attempt, delay_secs = delay.as_secs(), "Retrying fal-ai submit");
                sleep(delay).await;
            }

            let result = self.http
                .post(url)
                .header("Authorization", format!("Key {}", self.api_key))
                .header("Content-Type", "application/json")
                .json(params)
                .send()
                .await;

            match result {
                Ok(resp) => {
                    let status = resp.status();
                    if status.is_success() {
                        let queue_resp: FalQueueResponse = resp.json().await.map_err(|e| DoError {
                            code: DoErrorCode::ServerError,
                            message: format!("Failed to parse queue response: {}", e),
                        })?;
                        return Ok(queue_resp);
                    }

                    let body = resp.text().await.unwrap_or_default();

                    match status.as_u16() {
                        400 => {
                            return Err(DoError {
                                code: DoErrorCode::BadRequest,
                                message: format!("Bad request: {}", body),
                            });
                        }
                        401 => {
                            return Err(DoError {
                                code: DoErrorCode::Unauthorized,
                                message: "Invalid API key".to_string(),
                            });
                        }
                        429 => {
                            last_error = Some(DoError {
                                code: DoErrorCode::RateLimited,
                                message: "Rate limited by fal-ai".to_string(),
                            });
                            continue;
                        }
                        500..=599 => {
                            last_error = Some(DoError {
                                code: DoErrorCode::ServerError,
                                message: format!("Server error {}: {}", status, body),
                            });
                            continue;
                        }
                        _ => {
                            return Err(DoError {
                                code: DoErrorCode::ServerError,
                                message: format!("Unexpected status {}: {}", status, body),
                            });
                        }
                    }
                }
                Err(e) => {
                    last_error = Some(DoError {
                        code: DoErrorCode::ServerError,
                        message: format!("Request failed: {}", e),
                    });
                    continue;
                }
            }
        }

        Err(last_error.unwrap_or(DoError {
            code: DoErrorCode::ServerError,
            message: "All retries exhausted".to_string(),
        }))
    }

    /// Poll the fal-ai status URL until the request completes.
    async fn poll_until_complete(&self, status_url: &str) -> Result<String, DoError> {
        let max_polls = 120; // 2 minutes at 1s intervals
        for i in 0..max_polls {
            sleep(Duration::from_secs(1)).await;

            let resp = self.http
                .get(status_url)
                .header("Authorization", format!("Key {}", self.api_key))
                .send()
                .await
                .map_err(|e| DoError {
                    code: DoErrorCode::ServerError,
                    message: format!("Failed to poll status: {}", e),
                })?;

            if !resp.status().is_success() {
                let body = resp.text().await.unwrap_or_default();
                error!(poll = i, body = body, "Status poll failed");
                continue;
            }

            let queue_status: FalQueueStatus = resp.json().await.map_err(|e| DoError {
                code: DoErrorCode::ServerError,
                message: format!("Failed to parse status: {}", e),
            })?;

            debug!(status = queue_status.status, poll = i, "Queue status");

            match queue_status.status.as_str() {
                "COMPLETED" => {
                    if let Some(url) = queue_status.response_url {
                        return Ok(url);
                    }
                    // If no response_url, the status_url itself is the response
                    return Ok(status_url.replace("/status", ""));
                }
                "FAILED" => {
                    return Err(DoError {
                        code: DoErrorCode::ServerError,
                        message: "fal-ai request failed".to_string(),
                    });
                }
                _ => continue, // IN_QUEUE, IN_PROGRESS
            }
        }

        Err(DoError {
            code: DoErrorCode::Timeout,
            message: "Timed out waiting for fal-ai result".to_string(),
        })
    }

    /// Fetch the completed result from fal-ai.
    async fn fetch_result(&self, result_url: &str) -> Result<Vec<FalImage>, DoError> {
        let resp = self.http
            .get(result_url)
            .header("Authorization", format!("Key {}", self.api_key))
            .send()
            .await
            .map_err(|e| DoError {
                code: DoErrorCode::ServerError,
                message: format!("Failed to fetch result: {}", e),
            })?;

        let result: FalResponse = resp.json().await.map_err(|e| DoError {
            code: DoErrorCode::ServerError,
            message: format!("Failed to parse result: {}", e),
        })?;

        Ok(result.images)
    }

    /// Download an image from a URL.
    ///
    /// The image URL originates from the fal-ai response body. fal-ai is a
    /// trusted upstream, but the URL is response data; as defense-in-depth we
    /// reject any URL pointing at loopback/link-local/private ranges so a
    /// compromised or misbehaving upstream cannot pivot the gateway internally.
    async fn download_image(&self, url: &str) -> Result<Vec<u8>, DoError> {
        let safe_url = UrlSafetyPolicy::deny_list().validate(url).map_err(|e| DoError {
            code: DoErrorCode::BadRequest,
            message: format!("Unsafe image URL: {}", e),
        })?;

        let resp = self.http
            .get(safe_url)
            .send()
            .await
            .map_err(|e| DoError {
                code: DoErrorCode::ServerError,
                message: format!("Failed to download image: {}", e),
            })?;

        let bytes = resp.bytes().await.map_err(|e| DoError {
            code: DoErrorCode::ServerError,
            message: format!("Failed to read image bytes: {}", e),
        })?;

        Ok(bytes.to_vec())
    }
}

/// Simple token bucket rate limiter.
struct TokenBucketLimiter {
    interval: Duration,
    last_request: tokio::sync::Mutex<tokio::time::Instant>,
}

impl TokenBucketLimiter {
    fn new(requests_per_minute: u32) -> Self {
        let interval = if requests_per_minute > 0 {
            Duration::from_secs(60) / requests_per_minute
        } else {
            Duration::ZERO
        };

        Self {
            interval,
            last_request: tokio::sync::Mutex::new(tokio::time::Instant::now()),
        }
    }

    async fn acquire(&self) {
        if self.interval.is_zero() {
            return;
        }

        let mut last = self.last_request.lock().await;
        let now = tokio::time::Instant::now();
        let elapsed = now.duration_since(*last);

        if elapsed < self.interval {
            sleep(self.interval - elapsed).await;
        }

        *last = tokio::time::Instant::now();
    }
}
