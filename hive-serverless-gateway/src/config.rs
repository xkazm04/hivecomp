//! Environment variable configuration for the serverless gateway.

use std::env;

use crate::url_safety::UrlSafetyPolicy;

/// Configuration loaded from environment variables.
#[derive(Debug, Clone)]
pub struct Config {
    /// DO Gradient / fal-ai API key
    pub do_api_key: String,
    /// Coordinator API base URL (e.g. http://localhost:8000)
    pub coordinator_url: String,
    /// Dispatcher WebSocket URL (e.g. ws://localhost:8001)
    pub dispatcher_url: String,
    /// Unique node identifier for this gateway instance
    pub node_id: String,
    /// Region identifier
    pub region: String,
    /// Maximum concurrent DO API calls
    pub max_concurrent: usize,
    /// Rate limit: requests per minute to DO API
    pub rate_limit_rpm: u32,
    /// Port for HTTP health check endpoint
    pub health_port: u16,
    /// SSRF safety policy for untrusted outbound URLs (payload_url, result_url).
    pub url_safety: UrlSafetyPolicy,
}

impl Config {
    /// Load configuration from environment variables.
    ///
    /// # Panics
    /// Panics if required env vars (`GATEWAY_DO_API_KEY`, `GATEWAY_COORDINATOR_URL`,
    /// `GATEWAY_DISPATCHER_URL`) are missing.
    pub fn from_env() -> Self {
        Self {
            do_api_key: env::var("GATEWAY_DO_API_KEY")
                .expect("GATEWAY_DO_API_KEY is required"),
            coordinator_url: env::var("GATEWAY_COORDINATOR_URL")
                .expect("GATEWAY_COORDINATOR_URL is required"),
            dispatcher_url: env::var("GATEWAY_DISPATCHER_URL")
                .expect("GATEWAY_DISPATCHER_URL is required"),
            node_id: env::var("GATEWAY_NODE_ID")
                .unwrap_or_else(|_| "do-serverless-1".to_string()),
            region: env::var("GATEWAY_REGION")
                .unwrap_or_else(|_| "us-east-1".to_string()),
            max_concurrent: env::var("GATEWAY_MAX_CONCURRENT")
                .unwrap_or_else(|_| "5".to_string())
                .parse()
                .unwrap_or(5),
            rate_limit_rpm: env::var("GATEWAY_RATE_LIMIT_RPM")
                .unwrap_or_else(|_| "60".to_string())
                .parse()
                .unwrap_or(60),
            health_port: env::var("GATEWAY_HEALTH_PORT")
                .unwrap_or_else(|_| "8003".to_string())
                .parse()
                .unwrap_or(8003),
            url_safety: UrlSafetyPolicy::from_env(),
        }
    }
}
