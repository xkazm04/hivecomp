/**
 * Network Health & Connectivity Diagnostics Types
 */

/**
 * Overall connection quality indicator
 */
export type ConnectionQuality = 'excellent' | 'good' | 'fair' | 'poor' | 'offline';

/**
 * Individual diagnostic test status
 */
export type DiagnosticStatus = 'pending' | 'running' | 'passed' | 'failed' | 'warning' | 'skipped';

/**
 * Network health metrics from real-time monitoring
 */
export interface NetworkHealthMetrics {
  // Latency to coordinator (ms)
  latencyMs: number;
  // Latency trend (positive = increasing, negative = decreasing)
  latencyTrendMs: number;
  // Average latency over last minute
  avgLatencyMs: number;
  // Min/max latency observed
  minLatencyMs: number;
  maxLatencyMs: number;
  // Jitter (latency variance)
  jitterMs: number;
  // Packet loss percentage (0-100)
  packetLossPercent: number;
  // Upload speed sufficiency for image delivery (Mbps)
  uploadSpeedMbps: number;
  // Download speed (Mbps)
  downloadSpeedMbps: number;
  // Connection stability score (0-100)
  stabilityScore: number;
  // Time since last successful heartbeat (ms)
  timeSinceLastHeartbeatMs: number;
  // Number of reconnection attempts in last hour
  reconnectAttemptsLastHour: number;
  // Overall quality assessment
  quality: ConnectionQuality;
  // Last measurement timestamp
  lastUpdated: number;
}

/**
 * Individual diagnostic test result
 */
export interface DiagnosticTestResult {
  id: string;
  name: string;
  description: string;
  status: DiagnosticStatus;
  message: string | null;
  details: string | null;
  fixSuggestion: string | null;
  durationMs: number | null;
  timestamp: number;
}

/**
 * Diagnostic test definition
 */
export interface DiagnosticTest {
  id: string;
  name: string;
  description: string;
  category: 'connectivity' | 'firewall' | 'ports' | 'dns' | 'speed' | 'coordinator';
}

/**
 * Full diagnostics report
 */
export interface DiagnosticsReport {
  startedAt: number;
  completedAt: number | null;
  isRunning: boolean;
  tests: DiagnosticTestResult[];
  overallStatus: DiagnosticStatus;
  summary: string;
}

/**
 * Troubleshooting step
 */
export interface TroubleshootingStep {
  id: string;
  title: string;
  description: string;
  actionType: 'automatic' | 'manual' | 'link';
  actionLabel: string;
  actionUrl?: string;
  completed: boolean;
  result: 'pending' | 'success' | 'failed' | 'skipped';
  resultMessage: string | null;
}

/**
 * Troubleshooting wizard state
 */
export interface TroubleshootingWizardState {
  isOpen: boolean;
  currentStepIndex: number;
  steps: TroubleshootingStep[];
  issue: string | null;
  isRunning: boolean;
}

/**
 * Port check result
 */
export interface PortCheckResult {
  port: number;
  protocol: 'tcp' | 'udp';
  status: 'open' | 'closed' | 'filtered' | 'unknown';
  service: string;
  required: boolean;
}

/**
 * Firewall rule status
 */
export interface FirewallStatus {
  appAllowed: boolean;
  inboundRulesOk: boolean;
  outboundRulesOk: boolean;
  details: string[];
}

/**
 * DNS resolution result
 */
export interface DnsResolutionResult {
  hostname: string;
  resolved: boolean;
  ipAddresses: string[];
  resolutionTimeMs: number;
}

/**
 * Speed test result
 */
export interface SpeedTestResult {
  downloadMbps: number;
  uploadMbps: number;
  latencyMs: number;
  jitterMs: number;
  testServerLocation: string;
  timestamp: number;
}

/**
 * Coordinator reachability result
 */
export interface CoordinatorReachabilityResult {
  httpReachable: boolean;
  httpLatencyMs: number | null;
  wsReachable: boolean;
  wsLatencyMs: number | null;
  apiVersion: string | null;
  errorMessage: string | null;
}

/**
 * Network health event emitted from Rust backend
 */
export interface NetworkHealthEvent {
  type: 'metrics_update' | 'connection_issue' | 'recovery' | 'speed_test_complete';
  metrics?: NetworkHealthMetrics;
  issue?: string;
  timestamp: number;
}

/**
 * WebSocket connection quality level based on pong latency
 */
export type WebSocketConnectionQuality = 'good' | 'degraded' | 'poor';

/**
 * Event payload for WebSocket connection quality changes
 */
export interface ConnectionQualityChangedEvent {
  /** Previous quality level */
  previous_quality: WebSocketConnectionQuality;
  /** New quality level */
  new_quality: WebSocketConnectionQuality;
  /** Current average latency in milliseconds */
  avg_latency_ms: number;
  /** Number of consecutive failures (if any) */
  consecutive_failures: number;
  /** Timestamp when the quality changed */
  timestamp: number;
  /** Human-readable description of the new quality */
  description: string;
}

/**
 * Full network diagnostics command result
 */
export interface NetworkDiagnosticsResult {
  metrics: NetworkHealthMetrics;
  coordinatorReachability: CoordinatorReachabilityResult;
  portChecks: PortCheckResult[];
  dnsResolution: DnsResolutionResult[];
  firewallStatus: FirewallStatus;
  speedTest: SpeedTestResult | null;
  recommendations: string[];
}
