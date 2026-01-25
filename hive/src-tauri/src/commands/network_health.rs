use reqwest::Client;
use serde::{Deserialize, Serialize};
use specta::Type;
use std::collections::VecDeque;
use std::net::TcpStream;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::{Emitter, State, Window};
use tokio::sync::RwLock;
use tracing::{info, warn};

use crate::errors::AppError;
use crate::state::AppState;

/// Connection quality levels
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Type)]
#[serde(rename_all = "lowercase")]
pub enum ConnectionQuality {
    Excellent,
    Good,
    Fair,
    Poor,
    Offline,
}

/// Diagnostic test status
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Type)]
#[serde(rename_all = "lowercase")]
pub enum DiagnosticStatus {
    Pending,
    Running,
    Passed,
    Failed,
    Warning,
    Skipped,
}

/// Real-time network health metrics
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NetworkHealthMetrics {
    pub latency_ms: u32,
    pub latency_trend_ms: i32,
    pub avg_latency_ms: u32,
    pub min_latency_ms: u32,
    pub max_latency_ms: u32,
    pub jitter_ms: u32,
    pub packet_loss_percent: f32,
    pub upload_speed_mbps: f32,
    pub download_speed_mbps: f32,
    pub stability_score: u32,
    pub time_since_last_heartbeat_ms: u64,
    pub reconnect_attempts_last_hour: u32,
    pub quality: ConnectionQuality,
    pub last_updated: u64,
}

impl Default for NetworkHealthMetrics {
    fn default() -> Self {
        Self {
            latency_ms: 0,
            latency_trend_ms: 0,
            avg_latency_ms: 0,
            min_latency_ms: u32::MAX,
            max_latency_ms: 0,
            jitter_ms: 0,
            packet_loss_percent: 0.0,
            upload_speed_mbps: 0.0,
            download_speed_mbps: 0.0,
            stability_score: 100,
            time_since_last_heartbeat_ms: 0,
            reconnect_attempts_last_hour: 0,
            quality: ConnectionQuality::Offline,
            last_updated: 0,
        }
    }
}

/// Diagnostic test result
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticTestResult {
    pub id: String,
    pub name: String,
    pub description: String,
    pub status: DiagnosticStatus,
    pub message: Option<String>,
    pub details: Option<String>,
    pub fix_suggestion: Option<String>,
    pub duration_ms: Option<u64>,
    pub timestamp: u64,
}

/// Port check result
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PortCheckResult {
    pub port: u16,
    pub protocol: String,
    pub status: String,
    pub service: String,
    pub required: bool,
}

/// DNS resolution result
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DnsResolutionResult {
    pub hostname: String,
    pub resolved: bool,
    pub ip_addresses: Vec<String>,
    pub resolution_time_ms: u64,
}

/// Firewall status
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FirewallStatus {
    pub app_allowed: bool,
    pub inbound_rules_ok: bool,
    pub outbound_rules_ok: bool,
    pub details: Vec<String>,
}

/// Speed test result
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SpeedTestResult {
    pub download_mbps: f32,
    pub upload_mbps: f32,
    pub latency_ms: u32,
    pub jitter_ms: u32,
    pub test_server_location: String,
    pub timestamp: u64,
}

/// Coordinator reachability result
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CoordinatorReachabilityResult {
    pub http_reachable: bool,
    pub http_latency_ms: Option<u32>,
    pub ws_reachable: bool,
    pub ws_latency_ms: Option<u32>,
    pub api_version: Option<String>,
    pub error_message: Option<String>,
}

/// Full network diagnostics result
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NetworkDiagnosticsResult {
    pub metrics: NetworkHealthMetrics,
    pub coordinator_reachability: CoordinatorReachabilityResult,
    pub port_checks: Vec<PortCheckResult>,
    pub dns_resolution: Vec<DnsResolutionResult>,
    pub firewall_status: FirewallStatus,
    pub speed_test: Option<SpeedTestResult>,
    pub recommendations: Vec<String>,
}

/// Network health monitor state
pub struct NetworkHealthMonitor {
    latency_history: VecDeque<u32>,
    packet_sent: u32,
    packet_received: u32,
    last_heartbeat: Option<Instant>,
    reconnect_timestamps: VecDeque<Instant>,
    last_metrics: NetworkHealthMetrics,
}

impl NetworkHealthMonitor {
    pub fn new() -> Self {
        Self {
            latency_history: VecDeque::with_capacity(60),
            packet_sent: 0,
            packet_received: 0,
            last_heartbeat: None,
            reconnect_timestamps: VecDeque::with_capacity(100),
            last_metrics: NetworkHealthMetrics::default(),
        }
    }

    pub fn record_latency(&mut self, latency_ms: u32) {
        if self.latency_history.len() >= 60 {
            self.latency_history.pop_front();
        }
        self.latency_history.push_back(latency_ms);
        self.packet_sent += 1;
        self.packet_received += 1;
    }

    pub fn record_packet_loss(&mut self) {
        self.packet_sent += 1;
    }

    pub fn record_heartbeat(&mut self) {
        self.last_heartbeat = Some(Instant::now());
    }

    pub fn record_reconnect(&mut self) {
        let now = Instant::now();
        // Keep only reconnects from last hour
        while let Some(ts) = self.reconnect_timestamps.front() {
            if now.duration_since(*ts) > Duration::from_secs(3600) {
                self.reconnect_timestamps.pop_front();
            } else {
                break;
            }
        }
        self.reconnect_timestamps.push_back(now);
    }

    pub fn get_metrics(&mut self) -> NetworkHealthMetrics {
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_millis() as u64;

        // Calculate average latency
        let avg_latency = if !self.latency_history.is_empty() {
            self.latency_history.iter().sum::<u32>() / self.latency_history.len() as u32
        } else {
            0
        };

        // Calculate min/max latency
        let min_latency = self.latency_history.iter().min().copied().unwrap_or(0);
        let max_latency = self.latency_history.iter().max().copied().unwrap_or(0);

        // Calculate jitter (standard deviation)
        let jitter = if self.latency_history.len() > 1 {
            let mean = avg_latency as f64;
            let variance: f64 = self.latency_history.iter()
                .map(|&x| {
                    let diff = x as f64 - mean;
                    diff * diff
                })
                .sum::<f64>() / self.latency_history.len() as f64;
            variance.sqrt() as u32
        } else {
            0
        };

        // Calculate latency trend (compare last 10 vs previous 10)
        let latency_trend = if self.latency_history.len() >= 20 {
            let recent: u32 = self.latency_history.iter().rev().take(10).sum::<u32>() / 10;
            let previous: u32 = self.latency_history.iter().rev().skip(10).take(10).sum::<u32>() / 10;
            recent as i32 - previous as i32
        } else {
            0
        };

        // Calculate packet loss
        let packet_loss = if self.packet_sent > 0 {
            ((self.packet_sent - self.packet_received) as f32 / self.packet_sent as f32) * 100.0
        } else {
            0.0
        };

        // Time since last heartbeat
        let time_since_heartbeat = self.last_heartbeat
            .map(|t| t.elapsed().as_millis() as u64)
            .unwrap_or(u64::MAX);

        // Reconnects in last hour
        let now_instant = Instant::now();
        let reconnect_count = self.reconnect_timestamps.iter()
            .filter(|ts| now_instant.duration_since(**ts) < Duration::from_secs(3600))
            .count() as u32;

        // Calculate stability score (0-100)
        let mut stability_score = 100u32;

        // Penalize for packet loss
        stability_score = stability_score.saturating_sub((packet_loss * 2.0) as u32);

        // Penalize for high jitter
        if jitter > 50 {
            stability_score = stability_score.saturating_sub((jitter - 50) / 2);
        }

        // Penalize for reconnects
        stability_score = stability_score.saturating_sub(reconnect_count * 5);

        // Penalize for high latency
        if avg_latency > 200 {
            stability_score = stability_score.saturating_sub((avg_latency - 200) / 20);
        }

        // Determine quality
        let quality = if time_since_heartbeat > 30000 {
            ConnectionQuality::Offline
        } else if stability_score >= 90 && avg_latency < 100 {
            ConnectionQuality::Excellent
        } else if stability_score >= 70 && avg_latency < 200 {
            ConnectionQuality::Good
        } else if stability_score >= 50 && avg_latency < 500 {
            ConnectionQuality::Fair
        } else {
            ConnectionQuality::Poor
        };

        let current_latency = self.latency_history.back().copied().unwrap_or(0);

        self.last_metrics = NetworkHealthMetrics {
            latency_ms: current_latency,
            latency_trend_ms: latency_trend,
            avg_latency_ms: avg_latency,
            min_latency_ms: min_latency,
            max_latency_ms: max_latency,
            jitter_ms: jitter,
            packet_loss_percent: packet_loss,
            upload_speed_mbps: self.last_metrics.upload_speed_mbps,
            download_speed_mbps: self.last_metrics.download_speed_mbps,
            stability_score,
            time_since_last_heartbeat_ms: time_since_heartbeat,
            reconnect_attempts_last_hour: reconnect_count,
            quality,
            last_updated: now,
        };

        self.last_metrics.clone()
    }

    pub fn set_speed_test_results(&mut self, download: f32, upload: f32) {
        self.last_metrics.download_speed_mbps = download;
        self.last_metrics.upload_speed_mbps = upload;
    }
}

// Global network health monitor
lazy_static::lazy_static! {
    pub static ref NETWORK_HEALTH_MONITOR: Arc<RwLock<NetworkHealthMonitor>> =
        Arc::new(RwLock::new(NetworkHealthMonitor::new()));
}

/// Get current network health metrics
#[tauri::command]
pub async fn get_network_health_metrics(
    _state: State<'_, AppState>,
) -> Result<NetworkHealthMetrics, String> {
    let mut monitor = NETWORK_HEALTH_MONITOR.write().await;
    Ok(monitor.get_metrics())
}

/// Ping the coordinator and record latency
#[tauri::command]
pub async fn ping_coordinator(
    state: State<'_, AppState>,
) -> Result<u32, String> {
    let config = state.config.read().await;
    let coordinator_url = config.coordinator_url
        .clone()
        .unwrap_or_else(|| "http://localhost:8000".to_string());

    let client = Client::builder()
        .timeout(Duration::from_secs(10))
        .build()
        .map_err(|e| AppError::new(
            crate::errors::ErrorCode::NetworkTimeout,
            format!("Failed to create HTTP client: {}", e),
            "ping_coordinator"
        ).to_error_string())?;

    let start = Instant::now();
    let url = format!("{}/health", coordinator_url);

    match client.get(&url).send().await {
        Ok(response) => {
            let latency = start.elapsed().as_millis() as u32;

            if response.status().is_success() {
                let mut monitor = NETWORK_HEALTH_MONITOR.write().await;
                monitor.record_latency(latency);
                monitor.record_heartbeat();
                Ok(latency)
            } else {
                let mut monitor = NETWORK_HEALTH_MONITOR.write().await;
                monitor.record_packet_loss();
                Err(AppError::coordinator_unreachable(&url, &format!("HTTP status: {}", response.status()), "ping_coordinator").to_error_string())
            }
        }
        Err(e) => {
            let mut monitor = NETWORK_HEALTH_MONITOR.write().await;
            monitor.record_packet_loss();
            Err(AppError::coordinator_unreachable(&url, &e.to_string(), "ping_coordinator").to_error_string())
        }
    }
}

/// Run full network diagnostics
#[tauri::command]
pub async fn run_network_diagnostics(
    state: State<'_, AppState>,
    window: Window,
) -> Result<NetworkDiagnosticsResult, String> {
    info!("Starting full network diagnostics");

    let config = state.config.read().await;
    let coordinator_url = config.coordinator_url
        .clone()
        .unwrap_or_else(|| "http://localhost:8000".to_string());

    // Emit start event
    window.emit("network_diagnostics:start", ()).ok();

    // 1. Test coordinator reachability
    window.emit("network_diagnostics:progress", "Testing coordinator reachability...").ok();
    let coordinator_reachability = test_coordinator_reachability(&coordinator_url).await;

    // 2. DNS resolution tests
    window.emit("network_diagnostics:progress", "Testing DNS resolution...").ok();
    let dns_results = test_dns_resolution(&coordinator_url).await;

    // 3. Port checks
    window.emit("network_diagnostics:progress", "Checking required ports...").ok();
    let port_checks = check_required_ports(&coordinator_url).await;

    // 4. Firewall status
    window.emit("network_diagnostics:progress", "Checking firewall status...").ok();
    let firewall_status = check_firewall_status().await;

    // 5. Get current metrics
    let mut monitor = NETWORK_HEALTH_MONITOR.write().await;
    let metrics = monitor.get_metrics();
    drop(monitor);

    // 6. Generate recommendations
    let recommendations = generate_recommendations(
        &metrics,
        &coordinator_reachability,
        &port_checks,
        &dns_results,
        &firewall_status,
    );

    let result = NetworkDiagnosticsResult {
        metrics,
        coordinator_reachability,
        port_checks,
        dns_resolution: dns_results,
        firewall_status,
        speed_test: None, // Speed test is separate
        recommendations,
    };

    window.emit("network_diagnostics:complete", &result).ok();
    info!("Network diagnostics completed");

    Ok(result)
}

/// Test coordinator HTTP and WebSocket reachability
async fn test_coordinator_reachability(coordinator_url: &str) -> CoordinatorReachabilityResult {
    let client = Client::builder()
        .timeout(Duration::from_secs(10))
        .build()
        .unwrap();

    // Test HTTP
    let http_start = Instant::now();
    let http_result = client.get(&format!("{}/health", coordinator_url)).send().await;
    let (http_reachable, http_latency, api_version, error_message) = match http_result {
        Ok(response) => {
            let latency = http_start.elapsed().as_millis() as u32;
            if response.status().is_success() {
                // Try to get API version from response
                let version = response.headers()
                    .get("x-api-version")
                    .and_then(|v| v.to_str().ok())
                    .map(String::from);
                (true, Some(latency), version, None)
            } else {
                (false, Some(latency), None, Some(format!("HTTP status: {}", response.status())))
            }
        }
        Err(e) => (false, None, None, Some(e.to_string())),
    };

    // Test WebSocket (simplified - just check if port is open)
    let ws_url = coordinator_url.replace("http://", "").replace("https://", "");
    let ws_parts: Vec<&str> = ws_url.split(':').collect();
    let ws_host = ws_parts.get(0).unwrap_or(&"localhost");
    let ws_port: u16 = ws_parts.get(1)
        .and_then(|p| p.split('/').next())
        .and_then(|p| p.parse().ok())
        .unwrap_or(8000);

    let ws_start = Instant::now();
    let ws_reachable = TcpStream::connect_timeout(
        &format!("{}:{}", ws_host, ws_port).parse().unwrap(),
        Duration::from_secs(5),
    ).is_ok();
    let ws_latency = if ws_reachable {
        Some(ws_start.elapsed().as_millis() as u32)
    } else {
        None
    };

    CoordinatorReachabilityResult {
        http_reachable,
        http_latency_ms: http_latency,
        ws_reachable,
        ws_latency_ms: ws_latency,
        api_version,
        error_message,
    }
}

/// Test DNS resolution for coordinator hostname
async fn test_dns_resolution(coordinator_url: &str) -> Vec<DnsResolutionResult> {
    let mut results = Vec::new();

    // Extract hostname from URL
    let cleaned_url = coordinator_url
        .replace("http://", "")
        .replace("https://", "");
    let url_parts: Vec<&str> = cleaned_url.split(':').collect();
    let hostname = url_parts.first().unwrap_or(&"localhost").to_string();

    let start = Instant::now();
    let resolved = match tokio::net::lookup_host(format!("{}:80", hostname)).await {
        Ok(addrs) => {
            let ip_addresses: Vec<String> = addrs
                .map(|addr| addr.ip().to_string())
                .collect();
            (true, ip_addresses)
        }
        Err(_) => (false, Vec::new()),
    };

    results.push(DnsResolutionResult {
        hostname: hostname.clone(),
        resolved: resolved.0,
        ip_addresses: resolved.1,
        resolution_time_ms: start.elapsed().as_millis() as u64,
    });

    // Also test common public DNS
    let public_hosts = vec!["google.com", "cloudflare.com", "1.1.1.1"];
    for host in public_hosts {
        let start = Instant::now();
        let resolved = match tokio::net::lookup_host(format!("{}:80", host)).await {
            Ok(addrs) => {
                let ip_addresses: Vec<String> = addrs
                    .map(|addr| addr.ip().to_string())
                    .collect();
                (true, ip_addresses)
            }
            Err(_) => (false, Vec::new()),
        };

        results.push(DnsResolutionResult {
            hostname: host.to_string(),
            resolved: resolved.0,
            ip_addresses: resolved.1,
            resolution_time_ms: start.elapsed().as_millis() as u64,
        });
    }

    results
}

/// Check required network ports
async fn check_required_ports(coordinator_url: &str) -> Vec<PortCheckResult> {
    let mut results = Vec::new();

    // Extract host from URL
    let cleaned_url = coordinator_url
        .replace("http://", "")
        .replace("https://", "");
    let url_parts: Vec<&str> = cleaned_url.split(':').collect();
    let host = url_parts.first().unwrap_or(&"localhost").to_string();

    // Required ports to check
    let ports = vec![
        (80, "http", "HTTP", false),
        (443, "https", "HTTPS (TLS)", false),
        (8000, "tcp", "Coordinator API", true),
        (8080, "tcp", "Coordinator WebSocket", true),
    ];

    for (port, protocol, service, required) in ports {
        let addr = format!("{}:{}", host, port);
        let status = match TcpStream::connect_timeout(
            &addr.parse().unwrap_or_else(|_| format!("127.0.0.1:{}", port).parse().unwrap()),
            Duration::from_secs(3),
        ) {
            Ok(_) => "open",
            Err(e) => {
                if e.kind() == std::io::ErrorKind::TimedOut {
                    "filtered"
                } else {
                    "closed"
                }
            }
        };

        results.push(PortCheckResult {
            port,
            protocol: protocol.to_string(),
            status: status.to_string(),
            service: service.to_string(),
            required,
        });
    }

    results
}

/// Check firewall status (Windows-specific for now)
async fn check_firewall_status() -> FirewallStatus {
    let mut details = Vec::new();
    let app_allowed = true;
    let inbound_ok = true;
    let outbound_ok = true;

    #[cfg(target_os = "windows")]
    {
        // Check if Windows Firewall is enabled
        let output = std::process::Command::new("netsh")
            .args(["advfirewall", "show", "currentprofile"])
            .output();

        match output {
            Ok(output) => {
                let stdout = String::from_utf8_lossy(&output.stdout);
                if stdout.contains("State                                 ON") {
                    details.push("Windows Firewall is enabled".to_string());
                } else {
                    details.push("Windows Firewall may be disabled".to_string());
                }
            }
            Err(e) => {
                details.push(format!("Could not query firewall status: {}", e));
            }
        }

        // Note: Full firewall rule checking would require elevated privileges
        details.push("Outbound connections typically allowed by default".to_string());
    }

    #[cfg(not(target_os = "windows"))]
    {
        details.push("Firewall check not implemented for this OS".to_string());
    }

    FirewallStatus {
        app_allowed,
        inbound_rules_ok: inbound_ok,
        outbound_rules_ok: outbound_ok,
        details,
    }
}

/// Generate recommendations based on diagnostics
fn generate_recommendations(
    metrics: &NetworkHealthMetrics,
    coordinator: &CoordinatorReachabilityResult,
    ports: &[PortCheckResult],
    dns: &[DnsResolutionResult],
    _firewall: &FirewallStatus,
) -> Vec<String> {
    let mut recommendations = Vec::new();

    // Check coordinator reachability
    if !coordinator.http_reachable {
        recommendations.push(
            "Cannot reach coordinator. Check your internet connection and firewall settings."
                .to_string(),
        );
    }

    // Check DNS
    if let Some(coord_dns) = dns.first() {
        if !coord_dns.resolved {
            recommendations.push(
                "DNS resolution failed. Try using a different DNS server (e.g., 8.8.8.8 or 1.1.1.1)."
                    .to_string(),
            );
        }
    }

    // Check required ports
    for port in ports.iter().filter(|p| p.required) {
        if port.status != "open" {
            recommendations.push(format!(
                "Required port {} ({}) is {}. Check firewall rules.",
                port.port, port.service, port.status
            ));
        }
    }

    // Check latency
    if metrics.avg_latency_ms > 500 {
        recommendations.push(
            "High latency detected. Consider using a wired connection or moving closer to your router."
                .to_string(),
        );
    }

    // Check packet loss
    if metrics.packet_loss_percent > 5.0 {
        recommendations.push(
            "Significant packet loss detected. This may indicate network congestion or connectivity issues."
                .to_string(),
        );
    }

    // Check stability
    if metrics.stability_score < 70 {
        recommendations.push(
            "Low network stability. Consider restarting your router or checking for interference."
                .to_string(),
        );
    }

    // Check jitter
    if metrics.jitter_ms > 100 {
        recommendations.push(
            "High network jitter detected. This can cause inconsistent performance."
                .to_string(),
        );
    }

    // Check reconnects
    if metrics.reconnect_attempts_last_hour > 3 {
        recommendations.push(
            "Frequent reconnections detected. This may indicate an unstable connection."
                .to_string(),
        );
    }

    if recommendations.is_empty() {
        recommendations.push("Network health looks good!".to_string());
    }

    recommendations
}

/// Run a simple speed test
#[tauri::command]
pub async fn run_speed_test(
    window: Window,
) -> Result<SpeedTestResult, String> {
    info!("Starting speed test");
    window.emit("speed_test:start", ()).ok();

    let client = Client::builder()
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| AppError::new(
            crate::errors::ErrorCode::NetworkTimeout,
            format!("Failed to create HTTP client: {}", e),
            "run_speed_test"
        ).to_error_string())?;

    // Download test - use a small CDN file
    window.emit("speed_test:progress", "Testing download speed...").ok();
    let download_start = Instant::now();
    let download_url = "https://speed.cloudflare.com/__down?bytes=1000000"; // 1MB

    let download_result = client.get(download_url).send().await;
    let download_mbps = match download_result {
        Ok(response) => {
            let bytes = response.bytes().await.map_err(|e| e.to_string())?;
            let duration = download_start.elapsed().as_secs_f64();
            let mbps = (bytes.len() as f64 * 8.0) / (duration * 1_000_000.0);
            mbps as f32
        }
        Err(e) => {
            warn!("Download test failed: {}", e);
            0.0
        }
    };

    // Upload test - simulate with a small POST
    window.emit("speed_test:progress", "Testing upload speed...").ok();
    let upload_data = vec![0u8; 100_000]; // 100KB
    let upload_start = Instant::now();
    let upload_url = "https://speed.cloudflare.com/__up";

    let upload_result = client.post(upload_url)
        .body(upload_data.clone())
        .send()
        .await;
    let upload_mbps = match upload_result {
        Ok(_) => {
            let duration = upload_start.elapsed().as_secs_f64();
            let mbps = (upload_data.len() as f64 * 8.0) / (duration * 1_000_000.0);
            mbps as f32
        }
        Err(e) => {
            warn!("Upload test failed: {}", e);
            0.0
        }
    };

    // Latency test
    window.emit("speed_test:progress", "Testing latency...").ok();
    let latency_url = "https://speed.cloudflare.com/__down?bytes=1";
    let mut latencies = Vec::new();

    for _ in 0..5 {
        let start = Instant::now();
        if client.get(latency_url).send().await.is_ok() {
            latencies.push(start.elapsed().as_millis() as u32);
        }
    }

    let avg_latency = if !latencies.is_empty() {
        latencies.iter().sum::<u32>() / latencies.len() as u32
    } else {
        0
    };

    let jitter = if latencies.len() > 1 {
        let mean = avg_latency as f64;
        let variance: f64 = latencies.iter()
            .map(|&x| {
                let diff = x as f64 - mean;
                diff * diff
            })
            .sum::<f64>() / latencies.len() as f64;
        variance.sqrt() as u32
    } else {
        0
    };

    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_millis() as u64;

    let result = SpeedTestResult {
        download_mbps,
        upload_mbps,
        latency_ms: avg_latency,
        jitter_ms: jitter,
        test_server_location: "Cloudflare Edge".to_string(),
        timestamp: now,
    };

    // Update monitor with speed test results
    let mut monitor = NETWORK_HEALTH_MONITOR.write().await;
    monitor.set_speed_test_results(download_mbps, upload_mbps);

    window.emit("speed_test:complete", &result).ok();
    info!("Speed test completed: Download {:.2} Mbps, Upload {:.2} Mbps", download_mbps, upload_mbps);

    Ok(result)
}

/// Start continuous network health monitoring
#[tauri::command]
pub async fn start_network_health_monitoring(
    state: State<'_, AppState>,
    window: Window,
) -> Result<(), String> {
    info!("Starting network health monitoring");

    let config = state.config.read().await;
    let coordinator_url = config.coordinator_url
        .clone()
        .unwrap_or_else(|| "http://localhost:8000".to_string());
    drop(config);

    // Spawn monitoring task
    tokio::spawn(async move {
        let client = Client::builder()
            .timeout(Duration::from_secs(10))
            .build()
            .expect("Failed to create HTTP client");

        let health_url = format!("{}/health", coordinator_url);

        loop {
            let start = Instant::now();
            let result = client.get(&health_url).send().await;

            {
                let mut monitor = NETWORK_HEALTH_MONITOR.write().await;
                match result {
                    Ok(response) if response.status().is_success() => {
                        let latency = start.elapsed().as_millis() as u32;
                        monitor.record_latency(latency);
                        monitor.record_heartbeat();
                    }
                    _ => {
                        monitor.record_packet_loss();
                    }
                }

                let metrics = monitor.get_metrics();
                window.emit("network_health:update", &metrics).ok();
            }

            // Wait 5 seconds before next check
            tokio::time::sleep(Duration::from_secs(5)).await;
        }
    });

    Ok(())
}

/// Record a reconnection event
#[tauri::command]
pub async fn record_network_reconnect() -> Result<(), String> {
    let mut monitor = NETWORK_HEALTH_MONITOR.write().await;
    monitor.record_reconnect();
    Ok(())
}

/// Get connection quality color for UI
#[tauri::command]
pub fn get_connection_quality_color(quality: ConnectionQuality) -> String {
    match quality {
        ConnectionQuality::Excellent => "#10b981".to_string(), // emerald-500
        ConnectionQuality::Good => "#22c55e".to_string(),      // green-500
        ConnectionQuality::Fair => "#eab308".to_string(),      // yellow-500
        ConnectionQuality::Poor => "#f97316".to_string(),      // orange-500
        ConnectionQuality::Offline => "#ef4444".to_string(),   // red-500
    }
}
