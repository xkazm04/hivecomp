use reqwest::Client;
use std::time::Duration;
use thiserror::Error;
use tracing::{info, warn};

use super::messages::*;

/// Errors that can occur during HTTP operations
#[derive(Error, Debug)]
pub enum HttpError {
    #[error("Authentication token not set. Please authenticate before making this request.")]
    AuthTokenMissing,
    #[error("HTTP request failed: {0}")]
    RequestError(#[from] reqwest::Error),
    #[error("Payload fetch timed out after {0} seconds (max {1} retries exhausted)")]
    PayloadFetchTimeout(u64, u32),
}

impl HttpError {
    /// Get a sanitized external error message safe for API responses
    /// This message does not contain sensitive information like URLs, tokens, or internal details
    pub fn external_message(&self) -> &'static str {
        match self {
            HttpError::AuthTokenMissing => "Authentication required",
            HttpError::RequestError(_) => "Network request failed",
            HttpError::PayloadFetchTimeout(_, _) => "Payload fetch timed out",
        }
    }

    /// Get the full internal error message for logging
    /// This message may contain sensitive information and should NOT be exposed externally
    pub fn internal_message(&self) -> String {
        format!("{}", self)
    }
}

/// Helper to extract auth token or return error
fn get_auth_header(auth_token: &Option<String>) -> Result<String, HttpError> {
    auth_token
        .as_ref()
        .map(|token| format!("Bearer {}", token))
        .ok_or(HttpError::AuthTokenMissing)
}

#[derive(Clone)]
pub struct HttpClient {
    client: Client,
    base_url: String,
    auth_token: Option<String>,
}

impl HttpClient {
    pub fn new(base_url: String) -> Self {
        let client = Client::builder()
            .timeout(Duration::from_secs(30))
            .build()
            .expect("Failed to create HTTP client");

        Self {
            client,
            base_url,
            auth_token: None,
        }
    }

    pub fn set_auth_token(&mut self, token: String) {
        self.auth_token = Some(token);
    }

    pub fn get_auth_token(&self) -> Option<&String> {
        self.auth_token.as_ref()
    }

    /// Register as a new worker
    pub async fn register(
        &self,
        registration: WorkerRegistration,
    ) -> Result<RegistrationResponse, reqwest::Error> {
        let url = format!("{}/v1/workers/register", self.base_url);

        self.client
            .post(&url)
            .json(&registration)
            .send()
            .await?
            .error_for_status()?
            .json()
            .await
    }

    /// Accept an assigned job
    pub async fn accept_job(&self, job_id: &str) -> Result<(), HttpError> {
        let url = format!("{}/v1/workers/jobs/{}/accept", self.base_url, job_id);
        let auth_header = get_auth_header(&self.auth_token)?;

        self.client
            .post(&url)
            .header("Authorization", auth_header)
            .send()
            .await?
            .error_for_status()?;

        Ok(())
    }

    /// Report job completion to coordinator
    pub async fn report_completion(
        &self,
        job_id: &str,
        report: JobCompletionReport,
    ) -> Result<(), HttpError> {
        let url = format!("{}/v1/workers/jobs/{}/complete", self.base_url, job_id);
        let auth_header = get_auth_header(&self.auth_token)?;

        self.client
            .post(&url)
            .header("Authorization", auth_header)
            .json(&report)
            .send()
            .await?
            .error_for_status()?;

        Ok(())
    }

    /// Report job failure to coordinator with optional error code
    ///
    /// # Arguments
    /// * `job_id` - The job ID to report failure for
    /// * `error_message` - Human-readable error message
    /// * `error_code` - Optional numeric error code (see JobCompletionReport for codes)
    /// * `should_reassign` - Optional hint whether coordinator should reassign this job
    pub async fn report_failure(
        &self,
        job_id: &str,
        error_message: &str,
        error_code: Option<u32>,
        should_reassign: Option<bool>,
    ) -> Result<(), HttpError> {
        let url = format!("{}/v1/workers/jobs/{}/complete", self.base_url, job_id);
        let auth_header = get_auth_header(&self.auth_token)?;

        let report = JobCompletionReport {
            success: false,
            generation_time_ms: None,
            result_hash: None,
            error_message: Some(error_message.to_string()),
            result_url: None,
            error_code,
            should_reassign,
        };

        self.client
            .post(&url)
            .header("Authorization", auth_header)
            .json(&report)
            .send()
            .await?
            .error_for_status()?;

        Ok(())
    }

    /// Fetch encrypted payload from developer
    pub async fn fetch_payload(&self, payload_url: &str) -> Result<EncryptedPayload, reqwest::Error> {
        self.client.get(payload_url).send().await?.json().await
    }

    /// Fetch encrypted payload from developer with explicit timeout and retry logic
    ///
    /// This method implements a 30-second timeout per request with exponential backoff
    /// retry logic (max 3 attempts). If a developer endpoint is slow or malicious,
    /// the job won't hang indefinitely.
    ///
    /// # Arguments
    /// * `payload_url` - URL to fetch the payload from
    /// * `timeout_secs` - Timeout in seconds per attempt (default: 30)
    /// * `max_retries` - Maximum number of retry attempts (default: 3)
    ///
    /// # Returns
    /// * `Ok(EncryptedPayload)` - Successfully fetched payload
    /// * `Err(HttpError::PayloadFetchTimeout)` - All attempts timed out
    /// * `Err(HttpError::RequestError)` - Network or HTTP error
    pub async fn fetch_payload_with_retry(
        &self,
        payload_url: &str,
        timeout_secs: u64,
        max_retries: u32,
    ) -> Result<EncryptedPayload, HttpError> {
        let mut last_error: Option<reqwest::Error> = None;
        let mut timeout_count: u32 = 0;
        let initial_delay_ms: u64 = 1000; // 1 second initial delay
        let backoff_multiplier: f64 = 2.0; // Double each time: 1s, 2s, 4s

        for attempt in 0..=max_retries {
            if attempt > 0 {
                // Calculate delay with exponential backoff
                let delay_ms = (initial_delay_ms as f64 * backoff_multiplier.powi((attempt - 1) as i32)) as u64;
                info!(
                    "Retry attempt {} for payload fetch, waiting {}ms",
                    attempt, delay_ms
                );
                tokio::time::sleep(Duration::from_millis(delay_ms)).await;
            }

            // Create a new client with explicit timeout for this request
            let result = tokio::time::timeout(
                Duration::from_secs(timeout_secs),
                self.client.get(payload_url).send(),
            )
            .await;

            match result {
                Ok(response_result) => {
                    match response_result {
                        Ok(response) => {
                            match response.error_for_status() {
                                Ok(response) => {
                                    // Try to parse the JSON with timeout as well
                                    let json_result = tokio::time::timeout(
                                        Duration::from_secs(timeout_secs),
                                        response.json::<EncryptedPayload>(),
                                    )
                                    .await;

                                    match json_result {
                                        Ok(Ok(payload)) => {
                                            if attempt > 0 {
                                                info!(
                                                    "Payload fetch succeeded on retry attempt {}",
                                                    attempt
                                                );
                                            }
                                            return Ok(payload);
                                        }
                                        Ok(Err(e)) => {
                                            warn!(
                                                "Payload JSON parsing failed on attempt {}: {}",
                                                attempt, e
                                            );
                                            last_error = Some(e);
                                        }
                                        Err(_) => {
                                            warn!(
                                                "Payload JSON parsing timed out on attempt {} after {}s",
                                                attempt, timeout_secs
                                            );
                                            timeout_count += 1;
                                        }
                                    }
                                }
                                Err(e) => {
                                    warn!(
                                        "Payload fetch failed on attempt {} with status error: {}",
                                        attempt, e
                                    );
                                    last_error = Some(e);
                                }
                            }
                        }
                        Err(e) => {
                            // Check if this was a timeout error from reqwest
                            if e.is_timeout() {
                                warn!(
                                    "Payload fetch timed out on attempt {} after {}s",
                                    attempt, timeout_secs
                                );
                                timeout_count += 1;
                            } else {
                                warn!(
                                    "Payload fetch failed on attempt {} with network error: {}",
                                    attempt, e
                                );
                                last_error = Some(e);
                            }
                        }
                    }
                }
                Err(_) => {
                    // tokio::time::timeout elapsed
                    warn!(
                        "Payload fetch timed out on attempt {} after {}s (tokio timeout)",
                        attempt, timeout_secs
                    );
                    timeout_count += 1;
                }
            }
        }

        // All retries exhausted
        if timeout_count > max_retries / 2 {
            // Majority of failures were timeouts - return specific timeout error
            Err(HttpError::PayloadFetchTimeout(timeout_secs, max_retries))
        } else if let Some(e) = last_error {
            // Return the last network error
            Err(HttpError::RequestError(e))
        } else {
            // All attempts timed out
            Err(HttpError::PayloadFetchTimeout(timeout_secs, max_retries))
        }
    }

    /// Send encrypted result to developer
    pub async fn send_result(
        &self,
        result_url: &str,
        result: EncryptedResult,
    ) -> Result<(), reqwest::Error> {
        self.client
            .post(result_url)
            .json(&result)
            .send()
            .await?
            .error_for_status()?;

        Ok(())
    }

    /// Send encrypted result to developer with retry and exponential backoff
    /// Retries 3 times with delays of 1s, 2s, 4s before failing
    pub async fn send_result_with_retry(
        &self,
        result_url: &str,
        result: EncryptedResult,
        max_retries: u32,
        initial_delay_ms: u64,
        backoff_multiplier: f64,
    ) -> Result<u32, reqwest::Error> {
        let mut last_error: Option<reqwest::Error> = None;

        for attempt in 0..=max_retries {
            if attempt > 0 {
                // Calculate delay with exponential backoff
                let delay_ms = (initial_delay_ms as f64 * backoff_multiplier.powi((attempt - 1) as i32)) as u64;
                info!(
                    "Retry attempt {} for result upload, waiting {}ms",
                    attempt, delay_ms
                );
                tokio::time::sleep(Duration::from_millis(delay_ms)).await;
            }

            match self.client
                .post(result_url)
                .json(&result)
                .send()
                .await
            {
                Ok(response) => {
                    match response.error_for_status() {
                        Ok(_) => {
                            if attempt > 0 {
                                info!("Result upload succeeded on retry attempt {}", attempt);
                            }
                            return Ok(attempt);
                        }
                        Err(e) => {
                            warn!(
                                "Result upload failed on attempt {} with status error: {}",
                                attempt, e
                            );
                            last_error = Some(e);
                        }
                    }
                }
                Err(e) => {
                    warn!(
                        "Result upload failed on attempt {} with network error: {}",
                        attempt, e
                    );
                    last_error = Some(e);
                }
            }
        }

        Err(last_error.expect("Should have error after failed retries"))
    }

    /// Get worker earnings
    pub async fn get_earnings(&self) -> Result<WorkerEarnings, HttpError> {
        let url = format!("{}/v1/workers/me/earnings", self.base_url);
        let auth_header = get_auth_header(&self.auth_token)?;

        Ok(self
            .client
            .get(&url)
            .header("Authorization", auth_header)
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?)
    }

    /// Get worker profile
    pub async fn get_profile(&self) -> Result<serde_json::Value, HttpError> {
        let url = format!("{}/v1/workers/me", self.base_url);
        let auth_header = get_auth_header(&self.auth_token)?;

        Ok(self
            .client
            .get(&url)
            .header("Authorization", auth_header)
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?)
    }

    /// Check if the client has an authentication token set
    pub fn has_auth_token(&self) -> bool {
        self.auth_token.is_some()
    }

    /// Request a payout of available earnings
    pub async fn request_payout(
        &self,
        amount: u64,
        wallet_address: &str,
    ) -> Result<PayoutResponse, HttpError> {
        let url = format!("{}/v1/workers/me/payout", self.base_url);
        let auth_header = get_auth_header(&self.auth_token)?;

        let request = PayoutRequest {
            amount,
            wallet_address: wallet_address.to_string(),
        };

        Ok(self
            .client
            .post(&url)
            .header("Authorization", auth_header)
            .json(&request)
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?)
    }

    /// Get earnings history with optional pagination
    pub async fn get_earnings_history(
        &self,
        limit: Option<u32>,
        offset: Option<u32>,
    ) -> Result<EarningsHistoryResponse, HttpError> {
        let mut url = format!("{}/v1/workers/me/earnings/history", self.base_url);
        let auth_header = get_auth_header(&self.auth_token)?;

        // Add query parameters if provided
        let mut query_parts = Vec::new();
        if let Some(l) = limit {
            query_parts.push(format!("limit={}", l));
        }
        if let Some(o) = offset {
            query_parts.push(format!("offset={}", o));
        }
        if !query_parts.is_empty() {
            url = format!("{}?{}", url, query_parts.join("&"));
        }

        Ok(self
            .client
            .get(&url)
            .header("Authorization", auth_header)
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?)
    }

    // === Generic JSON API methods for character management ===

    /// Generic GET request that returns JSON
    pub async fn get_json<T: serde::de::DeserializeOwned>(
        &self,
        path: &str,
    ) -> Result<T, HttpError> {
        let token = self.auth_token.as_ref().ok_or(HttpError::AuthTokenMissing)?;
        let auth_header = format!("Bearer {}", token);
        let url = format!("{}{}", self.base_url, path);

        Ok(self
            .client
            .get(&url)
            .header("Authorization", auth_header)
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?)
    }

    /// Generic POST request with JSON body
    pub async fn post_json<T: serde::Serialize, R: serde::de::DeserializeOwned>(
        &self,
        path: &str,
        body: &T,
    ) -> Result<R, HttpError> {
        let token = self.auth_token.as_ref().ok_or(HttpError::AuthTokenMissing)?;
        let auth_header = format!("Bearer {}", token);
        let url = format!("{}{}", self.base_url, path);

        Ok(self
            .client
            .post(&url)
            .header("Authorization", auth_header)
            .json(body)
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?)
    }

    /// Generic PATCH request with JSON body
    pub async fn patch_json<T: serde::Serialize, R: serde::de::DeserializeOwned>(
        &self,
        path: &str,
        body: &T,
    ) -> Result<R, HttpError> {
        let token = self.auth_token.as_ref().ok_or(HttpError::AuthTokenMissing)?;
        let auth_header = format!("Bearer {}", token);
        let url = format!("{}{}", self.base_url, path);

        Ok(self
            .client
            .patch(&url)
            .header("Authorization", auth_header)
            .json(body)
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?)
    }

    /// Generic DELETE request
    pub async fn delete(&self, path: &str) -> Result<(), HttpError> {
        let token = self.auth_token.as_ref().ok_or(HttpError::AuthTokenMissing)?;
        let auth_header = format!("Bearer {}", token);
        let url = format!("{}{}", self.base_url, path);

        self.client
            .delete(&url)
            .header("Authorization", auth_header)
            .send()
            .await?
            .error_for_status()?;

        Ok(())
    }

    // === Queue API methods ===

    /// Get available jobs for this worker from the coordinator
    pub async fn get_available_jobs(
        &self,
        limit: Option<u32>,
        offset: Option<u32>,
    ) -> Result<AvailableJobsResponse, HttpError> {
        let mut url = "/v1/workers/jobs/available".to_string();
        let mut query_parts = Vec::new();
        if let Some(l) = limit {
            query_parts.push(format!("limit={}", l));
        }
        if let Some(o) = offset {
            query_parts.push(format!("offset={}", o));
        }
        if !query_parts.is_empty() {
            url = format!("{}?{}", url, query_parts.join("&"));
        }
        self.get_json(&url).await
    }

    /// Get queue statistics from the coordinator
    pub async fn get_queue_stats(&self) -> Result<QueueStatsResponse, HttpError> {
        self.get_json("/v1/workers/queue/stats").await
    }

    /// Get worker's job history from the coordinator
    pub async fn get_worker_job_history(
        &self,
        status: Option<&str>,
        limit: Option<u32>,
        offset: Option<u32>,
    ) -> Result<WorkerJobHistoryResponse, HttpError> {
        let mut url = "/v1/workers/me/jobs".to_string();
        let mut query_parts = Vec::new();
        if let Some(s) = status {
            query_parts.push(format!("status_filter={}", s));
        }
        if let Some(l) = limit {
            query_parts.push(format!("limit={}", l));
        }
        if let Some(o) = offset {
            query_parts.push(format!("offset={}", o));
        }
        if !query_parts.is_empty() {
            url = format!("{}?{}", url, query_parts.join("&"));
        }
        self.get_json(&url).await
    }

    /// Get worker's current queue status (active and pending jobs)
    pub async fn get_worker_queue(&self) -> Result<WorkerQueueResponse, HttpError> {
        self.get_json("/v1/workers/me/queue").await
    }

    // === Marketplace API methods ===

    /// Get detailed marketplace statistics
    pub async fn get_detailed_market_stats(&self) -> Result<DetailedMarketStats, HttpError> {
        self.get_json("/v1/marketplace/stats/detailed").await
    }

    /// Get pricing suggestion for a specific model
    pub async fn get_pricing_suggestion(&self, model: &str) -> Result<PricingSuggestion, HttpError> {
        let url = format!("/v1/marketplace/pricing/suggestion?model={}", model);
        self.get_json(&url).await
    }

    // === Pool API methods ===

    /// List public pools
    pub async fn list_pools(
        &self,
        limit: Option<u32>,
        offset: Option<u32>,
        search: Option<&str>,
    ) -> Result<PoolListResponse, HttpError> {
        let mut url = "/v1/pools".to_string();
        let mut query_parts = Vec::new();
        if let Some(l) = limit {
            query_parts.push(format!("limit={}", l));
        }
        if let Some(o) = offset {
            query_parts.push(format!("offset={}", o));
        }
        if let Some(s) = search {
            query_parts.push(format!("search={}", s));
        }
        if !query_parts.is_empty() {
            url = format!("{}?{}", url, query_parts.join("&"));
        }
        self.get_json(&url).await
    }

    /// Get pool details
    pub async fn get_pool(&self, pool_id: &str) -> Result<PoolResponse, HttpError> {
        let url = format!("/v1/pools/{}", pool_id);
        self.get_json(&url).await
    }

    /// Create a new pool
    pub async fn create_pool(&self, request: &PoolCreateRequest) -> Result<PoolResponse, HttpError> {
        self.post_json("/v1/pools", request).await
    }

    /// Join a pool
    pub async fn join_pool(&self, pool_id: &str, request: &JoinPoolRequest) -> Result<JoinRequestResponse, HttpError> {
        let url = format!("/v1/pools/{}/join", pool_id);
        self.post_json(&url, request).await
    }

    /// Leave a pool
    pub async fn leave_pool(&self, pool_id: &str) -> Result<serde_json::Value, HttpError> {
        let url = format!("/v1/pools/{}/leave", pool_id);
        self.delete(&url).await?;
        Ok(serde_json::json!({"success": true}))
    }

    /// Get my pools
    pub async fn get_my_pools(&self) -> Result<MyPoolsResponse, HttpError> {
        self.get_json("/v1/pools/me/memberships").await
    }

    /// Get pool members
    pub async fn get_pool_members(&self, pool_id: &str) -> Result<Vec<PoolMemberResponse>, HttpError> {
        let url = format!("/v1/pools/{}/members", pool_id);
        self.get_json(&url).await
    }
}
