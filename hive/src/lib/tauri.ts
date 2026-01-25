// Tauri API wrapper with fallback for development
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { listen as tauriListen, type UnlistenFn, type EventCallback } from '@tauri-apps/api/event';

// Re-export types needed by consumers
export type { UnlistenFn, EventCallback };
import { createLogger } from '@/lib/logger';
import type { CommandLog, CommandLogStats, CommandLogFilter } from '@/types/debug';

// Re-export all generated types for convenient access
export * from '@/types/generated';
export {
  type CommandResponse,
  type CommandError,
  isSuccessResponse,
  isErrorResponse,
  getErrorMessage,
  getRecoverySuggestions,
} from '@/types/generated';

const logger = createLogger('Tauri');

// ============================================================================
// Mock Failure Mode Configuration
// ============================================================================

/**
 * Configuration for mock failure modes in development testing.
 * These settings allow developers to test error handling paths that are
 * difficult to trigger in real conditions.
 *
 * Configure via:
 * - localStorage keys (for runtime changes)
 * - Direct modification of mockFailureConfig (for programmatic control)
 *
 * localStorage keys:
 * - MOCK_DOWNLOAD_FAIL_RATE: 0-100 (percentage chance of download failure)
 * - MOCK_NETWORK_LATENCY: milliseconds to add to all mock operations
 * - MOCK_JOB_FAIL_RATE: 0-100 (percentage chance of job execution failure)
 * - MOCK_ENGINE_INSTALL_FAIL_RATE: 0-100 (percentage chance of engine install failure)
 * - MOCK_CHECKSUM_FAIL_RATE: 0-100 (percentage chance of checksum verification failure)
 */
export interface MockFailureConfig {
  /** Percentage chance (0-100) of download operations failing */
  downloadFailRate: number;
  /** Additional latency (ms) to add to all mock operations */
  networkLatency: number;
  /** Percentage chance (0-100) of job execution failing */
  jobFailRate: number;
  /** Percentage chance (0-100) of engine installation failing */
  engineInstallFailRate: number;
  /** Percentage chance (0-100) of checksum verification failing */
  checksumFailRate: number;
}

/** Default mock failure configuration - all failures disabled */
const defaultMockFailureConfig: MockFailureConfig = {
  downloadFailRate: 0,
  networkLatency: 0,
  jobFailRate: 0,
  engineInstallFailRate: 0,
  checksumFailRate: 0,
};

/**
 * Current mock failure configuration.
 * Can be modified programmatically or via localStorage.
 */
export const mockFailureConfig: MockFailureConfig = { ...defaultMockFailureConfig };

/**
 * Load mock failure configuration from localStorage.
 * Call this on app startup to restore saved settings.
 */
export function loadMockFailureConfig(): void {
  if (typeof localStorage === 'undefined') return;

  try {
    const downloadFailRate = localStorage.getItem('MOCK_DOWNLOAD_FAIL_RATE');
    if (downloadFailRate !== null) {
      mockFailureConfig.downloadFailRate = Math.max(
        0,
        Math.min(100, parseInt(downloadFailRate, 10) || 0)
      );
    }

    const networkLatency = localStorage.getItem('MOCK_NETWORK_LATENCY');
    if (networkLatency !== null) {
      mockFailureConfig.networkLatency = Math.max(0, parseInt(networkLatency, 10) || 0);
    }

    const jobFailRate = localStorage.getItem('MOCK_JOB_FAIL_RATE');
    if (jobFailRate !== null) {
      mockFailureConfig.jobFailRate = Math.max(0, Math.min(100, parseInt(jobFailRate, 10) || 0));
    }

    const engineInstallFailRate = localStorage.getItem('MOCK_ENGINE_INSTALL_FAIL_RATE');
    if (engineInstallFailRate !== null) {
      mockFailureConfig.engineInstallFailRate = Math.max(
        0,
        Math.min(100, parseInt(engineInstallFailRate, 10) || 0)
      );
    }

    const checksumFailRate = localStorage.getItem('MOCK_CHECKSUM_FAIL_RATE');
    if (checksumFailRate !== null) {
      mockFailureConfig.checksumFailRate = Math.max(
        0,
        Math.min(100, parseInt(checksumFailRate, 10) || 0)
      );
    }

    logger.log('[Mock] Loaded failure config:', mockFailureConfig);
  } catch (e) {
    logger.warn('[Mock] Failed to load failure config from localStorage:', e);
  }
}

/**
 * Update mock failure configuration and persist to localStorage.
 */
export function setMockFailureConfig(config: Partial<MockFailureConfig>): void {
  if (config.downloadFailRate !== undefined) {
    mockFailureConfig.downloadFailRate = Math.max(0, Math.min(100, config.downloadFailRate));
    localStorage?.setItem('MOCK_DOWNLOAD_FAIL_RATE', String(mockFailureConfig.downloadFailRate));
  }

  if (config.networkLatency !== undefined) {
    mockFailureConfig.networkLatency = Math.max(0, config.networkLatency);
    localStorage?.setItem('MOCK_NETWORK_LATENCY', String(mockFailureConfig.networkLatency));
  }

  if (config.jobFailRate !== undefined) {
    mockFailureConfig.jobFailRate = Math.max(0, Math.min(100, config.jobFailRate));
    localStorage?.setItem('MOCK_JOB_FAIL_RATE', String(mockFailureConfig.jobFailRate));
  }

  if (config.engineInstallFailRate !== undefined) {
    mockFailureConfig.engineInstallFailRate = Math.max(
      0,
      Math.min(100, config.engineInstallFailRate)
    );
    localStorage?.setItem(
      'MOCK_ENGINE_INSTALL_FAIL_RATE',
      String(mockFailureConfig.engineInstallFailRate)
    );
  }

  if (config.checksumFailRate !== undefined) {
    mockFailureConfig.checksumFailRate = Math.max(0, Math.min(100, config.checksumFailRate));
    localStorage?.setItem('MOCK_CHECKSUM_FAIL_RATE', String(mockFailureConfig.checksumFailRate));
  }

  logger.log('[Mock] Updated failure config:', mockFailureConfig);
}

/**
 * Reset mock failure configuration to defaults.
 */
export function resetMockFailureConfig(): void {
  Object.assign(mockFailureConfig, defaultMockFailureConfig);
  localStorage?.removeItem('MOCK_DOWNLOAD_FAIL_RATE');
  localStorage?.removeItem('MOCK_NETWORK_LATENCY');
  localStorage?.removeItem('MOCK_JOB_FAIL_RATE');
  localStorage?.removeItem('MOCK_ENGINE_INSTALL_FAIL_RATE');
  localStorage?.removeItem('MOCK_CHECKSUM_FAIL_RATE');
  logger.log('[Mock] Reset failure config to defaults');
}

/**
 * Get current mock failure configuration (read-only copy).
 */
export function getMockFailureConfig(): Readonly<MockFailureConfig> {
  return { ...mockFailureConfig };
}

/**
 * Check if a failure should occur based on failure rate percentage.
 */
function shouldFail(failRatePercent: number): boolean {
  if (failRatePercent <= 0) return false;
  if (failRatePercent >= 100) return true;
  return Math.random() * 100 < failRatePercent;
}

/**
 * Apply configured network latency.
 */
async function applyMockLatency(): Promise<void> {
  if (mockFailureConfig.networkLatency > 0) {
    await new Promise((resolve) => setTimeout(resolve, mockFailureConfig.networkLatency));
  }
}

/**
 * Mock error types for different failure scenarios.
 */
export class MockDownloadError extends Error {
  constructor(
    message: string,
    public readonly modelId?: string
  ) {
    super(message);
    this.name = 'MockDownloadError';
  }
}

export class MockNetworkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MockNetworkError';
  }
}

export class MockJobError extends Error {
  constructor(
    message: string,
    public readonly jobId?: string
  ) {
    super(message);
    this.name = 'MockJobError';
  }
}

export class MockEngineInstallError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MockEngineInstallError';
  }
}

export class MockChecksumError extends Error {
  constructor(
    message: string,
    public readonly modelId?: string
  ) {
    super(message);
    this.name = 'MockChecksumError';
  }
}

// Load config on module initialization (if in browser)
if (typeof window !== 'undefined') {
  loadMockFailureConfig();
}

// ============================================================================
// Frontend Command Tracing Infrastructure
// ============================================================================

/** Maximum number of command logs to keep in memory */
const MAX_COMMAND_LOG_SIZE = 100;

/** IndexedDB database name and store name */
const COMMAND_LOG_DB_NAME = 'hive-command-logs';
const COMMAND_LOG_STORE_NAME = 'command-logs';
const COMMAND_LOG_DB_VERSION = 1;

/** In-memory command log storage */
const commandLogHistory: CommandLog[] = [];

/** IndexedDB database reference */
let commandLogDb: globalThis.IDBDatabase | null = null;

/**
 * Generate a unique request ID matching backend format (8-char UUID prefix)
 */
function generateRequestId(): string {
  // Generate UUID v4 and take first 8 characters (matching backend format)
  const uuid = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
  return uuid.substring(0, 8);
}

/**
 * Initialize IndexedDB for command log persistence
 */
async function initCommandLogDb(): Promise<globalThis.IDBDatabase | null> {
  if (commandLogDb) {
    return commandLogDb;
  }

  // Skip IndexedDB in non-browser environments
  if (typeof globalThis.indexedDB === 'undefined') {
    return null;
  }

  return new Promise((resolve) => {
    try {
      const request = globalThis.indexedDB.open(COMMAND_LOG_DB_NAME, COMMAND_LOG_DB_VERSION);

      request.onerror = () => {
        logger.warn('IndexedDB not available for command log persistence');
        resolve(null);
      };

      request.onsuccess = () => {
        commandLogDb = request.result;
        resolve(commandLogDb);
      };

      request.onupgradeneeded = (event) => {
        const db = (event.target as globalThis.IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(COMMAND_LOG_STORE_NAME)) {
          const store = db.createObjectStore(COMMAND_LOG_STORE_NAME, {
            keyPath: 'requestId',
          });
          store.createIndex('startedAt', 'startedAt', { unique: false });
          store.createIndex('commandName', 'commandName', { unique: false });
          store.createIndex('success', 'success', { unique: false });
        }
      };
    } catch {
      logger.warn('Failed to initialize IndexedDB for command logs');
      resolve(null);
    }
  });
}

/**
 * Persist a command log to IndexedDB
 */
async function persistCommandLog(log: CommandLog): Promise<void> {
  const db = await initCommandLogDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const transaction = db.transaction([COMMAND_LOG_STORE_NAME], 'readwrite');
      const store = transaction.objectStore(COMMAND_LOG_STORE_NAME);

      store.add(log);

      // Clean up old entries (keep last MAX_COMMAND_LOG_SIZE * 2 for crash recovery)
      const countRequest = store.count();
      countRequest.onsuccess = () => {
        const count = countRequest.result;
        if (count > MAX_COMMAND_LOG_SIZE * 2) {
          // Delete oldest entries
          const index = store.index('startedAt');
          const deleteCount = count - MAX_COMMAND_LOG_SIZE * 2;
          const cursorRequest = index.openCursor();
          let deleted = 0;

          cursorRequest.onsuccess = (e) => {
            const target = e.target as globalThis.IDBRequest<globalThis.IDBCursorWithValue>;
            const cursor = target.result;
            if (cursor && deleted < deleteCount) {
              store.delete(cursor.primaryKey);
              deleted++;
              cursor.continue();
            }
          };
        }
      };

      transaction.oncomplete = () => resolve();
      transaction.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Load command logs from IndexedDB (for crash recovery)
 */
async function loadCommandLogsFromDb(): Promise<CommandLog[]> {
  const db = await initCommandLogDb();
  if (!db) return [];

  return new Promise((resolve) => {
    try {
      const transaction = db.transaction([COMMAND_LOG_STORE_NAME], 'readonly');
      const store = transaction.objectStore(COMMAND_LOG_STORE_NAME);
      const index = store.index('startedAt');
      const request = index.openCursor(null, 'prev'); // Most recent first
      const logs: CommandLog[] = [];

      request.onsuccess = (e) => {
        const cursor = (e.target as globalThis.IDBRequest<globalThis.IDBCursorWithValue>).result;
        if (cursor && logs.length < MAX_COMMAND_LOG_SIZE * 2) {
          logs.push(cursor.value as CommandLog);
          cursor.continue();
        } else {
          resolve(logs);
        }
      };

      request.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

/**
 * Add a command log entry to in-memory storage and persist to IndexedDB
 */
function addCommandLog(log: CommandLog): void {
  // Add to in-memory storage
  commandLogHistory.push(log);

  // Trim to MAX_COMMAND_LOG_SIZE
  while (commandLogHistory.length > MAX_COMMAND_LOG_SIZE) {
    commandLogHistory.shift();
  }

  // Persist to IndexedDB asynchronously (fire and forget)
  persistCommandLog(log).catch(() => {
    // Silently ignore persistence errors
  });
}

/**
 * Serialize arguments for logging (truncate large values)
 * Returns an object with the serialized string and whether it was truncated
 */
function serializeArgs(
  args?: Record<string, unknown>
): { json: string; truncated: boolean } | null {
  if (!args || Object.keys(args).length === 0) {
    return null;
  }

  try {
    const serialized = JSON.stringify(args);
    // Truncate very large arguments
    if (serialized.length > 1000) {
      return { json: serialized.substring(0, 997) + '...', truncated: true };
    }
    return { json: serialized, truncated: false };
  } catch {
    return { json: '[Serialization Error]', truncated: true };
  }
}

/**
 * Get command history from in-memory storage with optional filtering
 */
export function getCommandHistory(filter?: CommandLogFilter): CommandLog[] {
  let logs = [...commandLogHistory].reverse(); // Most recent first

  if (filter) {
    if (filter.commandName) {
      const searchTerm = filter.commandName.toLowerCase();
      logs = logs.filter((log) => log.commandName.toLowerCase().includes(searchTerm));
    }

    if (filter.onlyErrors) {
      logs = logs.filter((log) => !log.success);
    }

    if (filter.minDurationMs !== undefined) {
      logs = logs.filter((log) => log.durationMs >= filter.minDurationMs!);
    }

    if (filter.since !== undefined) {
      logs = logs.filter((log) => log.startedAt >= filter.since!);
    }

    if (filter.limit !== undefined) {
      logs = logs.slice(0, filter.limit);
    }
  }

  return logs;
}

/**
 * Get command history statistics
 */
export function getCommandHistoryStats(): CommandLogStats {
  const logs = commandLogHistory;
  const total = logs.length;
  const errors = logs.filter((l) => !l.success).length;
  const totalDuration = logs.reduce((sum, l) => sum + l.durationMs, 0);
  const avgDuration = total > 0 ? Math.round(totalDuration / total) : 0;

  // Find slowest commands
  const sortedByDuration = [...logs].sort((a, b) => b.durationMs - a.durationMs);
  const slowest = sortedByDuration.slice(0, 5);

  // Count by command name
  const commandCounts = new Map<string, number>();
  for (const log of logs) {
    const count = commandCounts.get(log.commandName) || 0;
    commandCounts.set(log.commandName, count + 1);
  }
  const topCommands: [string, number][] = [...commandCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);

  return {
    totalCommands: total,
    errorCount: errors,
    avgDurationMs: avgDuration,
    slowestCommands: slowest,
    topCommands,
  };
}

/**
 * Clear command history (both in-memory and IndexedDB)
 */
export async function clearCommandHistory(): Promise<void> {
  // Clear in-memory
  commandLogHistory.length = 0;

  // Clear IndexedDB
  const db = await initCommandLogDb();
  if (db) {
    return new Promise((resolve) => {
      try {
        const transaction = db.transaction([COMMAND_LOG_STORE_NAME], 'readwrite');
        const store = transaction.objectStore(COMMAND_LOG_STORE_NAME);
        store.clear();
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
}

/**
 * Load persisted command logs from IndexedDB (for crash recovery)
 * Call this on app startup to restore command history
 */
export async function restoreCommandHistory(): Promise<number> {
  const persistedLogs = await loadCommandLogsFromDb();

  // Add persisted logs to in-memory storage (they are already in reverse order)
  for (const log of persistedLogs.reverse()) {
    if (commandLogHistory.length < MAX_COMMAND_LOG_SIZE) {
      commandLogHistory.push(log);
    }
  }

  return persistedLogs.length;
}

// ============================================================================
// Mock Response Type Definitions
// ============================================================================

/** Model file existence check result */
export interface ModelFileInfo {
  id: string;
  filename: string;
  path: string;
  size_bytes: number;
  exists: boolean;
}

/** Model checksum verification result */
export interface ChecksumVerificationResult {
  model_id: string;
  filename: string;
  is_valid: boolean;
  expected_sha256: string;
  actual_sha256: string;
  error: string | null;
}

/** Information about a partial/resumable download */
export interface PartialDownloadInfo {
  model_id: string;
  filename: string;
  downloaded_bytes: number;
  total_bytes: number;
  progress_percent: number;
  is_resumable: boolean;
  was_cancelled: boolean;
  age_seconds: number;
  partial_file_path: string;
}

/** GPU statistics from hardware monitoring */
export interface RawGpuStats {
  temperature: number;
  utilization_gpu: number;
  utilization_memory: number;
  memory_used_mb: number;
  memory_total_mb: number;
  power_draw_watts: number;
  power_limit_watts: number;
  fan_speed: number;
  clock_core_mhz: number;
  clock_memory_mhz: number;
}

/** Engine installation status */
export interface EngineStatus {
  installed: boolean;
  version: string | null;
  backend: string | null;
  binary_path: string | null;
  bin_dir: string;
}

/** Backend information for engine download */
export interface BackendInfo {
  id: string;
  name: string;
  description: string;
  supported_gpus: string;
}

/** Engine download information */
export interface EngineDownloadInfo {
  version: string;
  backends: BackendInfo[];
  recommended_backend: string;
  estimated_size: number;
}

// ============================================================================
// Mock Data Factories
// ============================================================================

function createMockModelFileInfo(id: string, filename: string): ModelFileInfo {
  return {
    id,
    filename,
    path: `C:\\mock\\models\\${filename}`,
    size_bytes: 0,
    exists: false,
  };
}

function createMockChecksumResult(
  modelId: string,
  filename: string,
  expectedSha256: string
): ChecksumVerificationResult {
  return {
    model_id: modelId,
    filename,
    is_valid: true,
    expected_sha256: expectedSha256,
    actual_sha256: expectedSha256,
    error: null,
  };
}

function createMockGpuStats(): RawGpuStats {
  return {
    temperature: 58 + Math.floor(Math.random() * 15),
    utilization_gpu: 35 + Math.floor(Math.random() * 40),
    utilization_memory: 30 + Math.floor(Math.random() * 30),
    memory_used_mb: 3000 + Math.floor(Math.random() * 2000),
    memory_total_mb: 8192,
    power_draw_watts: 100 + Math.floor(Math.random() * 80),
    power_limit_watts: 220,
    fan_speed: 45 + Math.floor(Math.random() * 25),
    clock_core_mhz: 1600 + Math.floor(Math.random() * 400),
    clock_memory_mhz: 7000 + Math.floor(Math.random() * 500),
  };
}

function createMockEngineStatus(): EngineStatus {
  return {
    installed: false,
    version: null,
    backend: null,
    binary_path: null,
    bin_dir: 'C:\\mock\\GPUHive\\bin',
  };
}

function createMockEngineDownloadInfo(): EngineDownloadInfo {
  return {
    version: 'master-406-d939f6e',
    backends: [
      {
        id: 'cuda',
        name: 'CUDA',
        description: 'Best performance for NVIDIA GPUs',
        supported_gpus: 'NVIDIA GTX 10xx, RTX 20xx/30xx/40xx',
      },
      {
        id: 'rocm',
        name: 'ROCm',
        description: 'Native AMD GPU acceleration',
        supported_gpus: 'AMD RX 5000/6000/7000 series',
      },
      {
        id: 'vulkan',
        name: 'Vulkan',
        description: 'Universal GPU support',
        supported_gpus: 'Any modern GPU (NVIDIA, AMD, Intel)',
      },
    ],
    recommended_backend: 'cuda',
    estimated_size: 300_000_000,
  };
}

function createMockCommandLog(): CommandLog {
  const commands = [
    'get_config',
    'detect_gpus',
    'fetch_gpu_stats',
    'get_worker_state',
    'check_model_exists',
    'check_engine_installed',
    'get_network_status',
    'get_earnings',
  ];

  return {
    requestId: Math.random().toString(36).substring(2, 10),
    commandName: commands[Math.floor(Math.random() * commands.length)],
    arguments: Math.random() > 0.8 ? '{"modelId":"sdxl-turbo"}' : null,
    startedAt: Date.now() - Math.floor(Math.random() * 100000),
    durationMs: Math.floor(Math.random() * 100) + 5,
    success: Math.random() > 0.1,
    error: Math.random() > 0.9 ? 'Network timeout' : null,
    level: Math.random() > 0.1 ? 'info' : 'error',
  };
}

function createMockCommandLogStats(history: CommandLog[]): CommandLogStats {
  return {
    totalCommands: 42,
    errorCount: 3,
    avgDurationMs: 45,
    slowestCommands: history.slice(0, 5),
    topCommands: [
      ['get_config', 15],
      ['fetch_gpu_stats', 12],
      ['get_worker_state', 8],
      ['check_model_exists', 5],
      ['detect_gpus', 2],
    ],
  };
}

// ============================================================================
// Public API
// ============================================================================

// Check if we're running in Tauri
export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/**
 * Auto-instrumented invoke wrapper with request tracing.
 *
 * Automatically logs all commands with:
 * - Unique request IDs (matching backend CommandLog format)
 * - Execution timing
 * - Serialized arguments
 * - Success/failure status
 *
 * Command history is stored in memory (last 100 commands) with IndexedDB
 * fallback for crash debugging.
 */
export async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const requestId = generateRequestId();
  const startedAt = Date.now();
  const serializedArgs = serializeArgs(args);

  // Log command start - only parse JSON if not truncated to avoid parse errors
  const logArgs = serializedArgs
    ? serializedArgs.truncated
      ? serializedArgs.json
      : JSON.parse(serializedArgs.json)
    : null;
  logger.log(`[${requestId}] ${cmd} started`, logArgs);

  if (!isTauri()) {
    logger.warn(`[${requestId}] [Mock] Tauri command:`, cmd, args);

    try {
      // Apply configurable network latency for mock mode
      await applyMockLatency();

      const result = await getMockResponseAsync<T>(cmd, args);
      const durationMs = Date.now() - startedAt;

      // Log success
      addCommandLog({
        requestId,
        commandName: cmd,
        arguments: serializedArgs?.json ?? null,
        startedAt,
        durationMs,
        success: true,
        error: null,
        level: 'info',
      });

      logger.log(`[${requestId}] ${cmd} completed in ${durationMs}ms`);
      return result;
    } catch (err) {
      const durationMs = Date.now() - startedAt;
      const errorMessage = err instanceof Error ? err.message : String(err);

      // Log error
      addCommandLog({
        requestId,
        commandName: cmd,
        arguments: serializedArgs?.json ?? null,
        startedAt,
        durationMs,
        success: false,
        error: errorMessage,
        level: 'error',
      });

      logger.error(`[${requestId}] ${cmd} failed after ${durationMs}ms:`, errorMessage);
      throw err;
    }
  }

  try {
    const result = await tauriInvoke<T>(cmd, args);
    const durationMs = Date.now() - startedAt;

    // Log success
    addCommandLog({
      requestId,
      commandName: cmd,
      arguments: serializedArgs?.json ?? null,
      startedAt,
      durationMs,
      success: true,
      error: null,
      level: 'info',
    });

    logger.log(`[${requestId}] ${cmd} completed in ${durationMs}ms`);
    return result;
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    const errorMessage = err instanceof Error ? err.message : String(err);

    // Log error
    addCommandLog({
      requestId,
      commandName: cmd,
      arguments: serializedArgs?.json ?? null,
      startedAt,
      durationMs,
      success: false,
      error: errorMessage,
      level: 'error',
    });

    logger.error(`[${requestId}] ${cmd} failed after ${durationMs}ms:`, errorMessage);
    throw err;
  }
}

// Track mock GPU monitoring interval
let mockGpuMonitoringInterval: ReturnType<typeof setInterval> | null = null;

// Safe listen wrapper
export async function listen<T>(event: string, handler: EventCallback<T>): Promise<UnlistenFn> {
  if (!isTauri()) {
    logger.warn('[Mock] Listening for event:', event);

    // For GPU stats events in mock mode, simulate event-driven updates
    if (event === 'gpu:stats') {
      // Don't start if already running
      if (mockGpuMonitoringInterval === null) {
        // Simulate event-driven GPU stats with small random variations
        let lastTemp = 60;
        let lastUtil = 40;
        let lastMemUtil = 35;

        mockGpuMonitoringInterval = setInterval(() => {
          // Only emit if values "changed" (simulate threshold logic)
          const tempDelta = Math.floor(Math.random() * 3) - 1;
          const utilDelta = Math.floor(Math.random() * 8) - 4;
          const memUtilDelta = Math.floor(Math.random() * 5) - 2;

          // Apply deltas with bounds
          lastTemp = Math.max(45, Math.min(85, lastTemp + tempDelta));
          lastUtil = Math.max(0, Math.min(100, lastUtil + utilDelta));
          lastMemUtil = Math.max(20, Math.min(80, lastMemUtil + memUtilDelta));

          const mockPayload = {
            temperature: lastTemp,
            utilization_gpu: lastUtil,
            utilization_memory: lastMemUtil,
            memory_used_mb: Math.round((lastMemUtil / 100) * 8192),
            memory_total_mb: 8192,
            power_draw_watts: 100 + Math.floor(lastUtil * 1.2),
            power_limit_watts: 220,
            fan_speed: 45 + Math.floor(lastTemp * 0.3),
            clock_core_mhz: 1600 + lastUtil * 4,
            clock_memory_mhz: 7000,
          };

          // Call the handler with mock event (type-cast to match Tauri Event structure)
          handler({
            event: 'gpu:stats',
            payload: mockPayload as T,
            id: Math.random(),
          });
        }, 2000); // Emit every 2 seconds in mock mode (similar to old polling)
      }

      return () => {
        if (mockGpuMonitoringInterval !== null) {
          clearInterval(mockGpuMonitoringInterval);
          mockGpuMonitoringInterval = null;
        }
      };
    }

    // Return a no-op unlisten function for other events
    return () => {};
  }

  return tauriListen<T>(event, handler);
}

// ============================================================================
// Mock Playground Generation State
// ============================================================================

// Track mock playground generations status
interface MockPlaygroundStatus {
  status: 'queued' | 'processing' | 'completed' | 'failed';
  progress: number;
  currentStep?: number;
  totalSteps?: number;
  error?: string;
}

const mockPlaygroundGenerations = new Map<string, MockPlaygroundStatus>();

/**
 * Simulate playground generation progress for mock mode.
 */
function simulateMockPlaygroundGeneration(generationId: string): void {
  const totalSteps = 20;
  let currentStep = 0;

  // Start in queued state
  mockPlaygroundGenerations.set(generationId, {
    status: 'queued',
    progress: 0,
    currentStep: 0,
    totalSteps,
  });

  // After a brief queue delay, start processing
  setTimeout(() => {
    mockPlaygroundGenerations.set(generationId, {
      status: 'processing',
      progress: 0,
      currentStep: 0,
      totalSteps,
    });

    const interval = setInterval(() => {
      currentStep++;
      const progress = Math.round((currentStep / totalSteps) * 100);

      if (currentStep >= totalSteps) {
        clearInterval(interval);
        mockPlaygroundGenerations.set(generationId, {
          status: 'completed',
          progress: 100,
          currentStep: totalSteps,
          totalSteps,
        });
      } else {
        mockPlaygroundGenerations.set(generationId, {
          status: 'processing',
          progress,
          currentStep,
          totalSteps,
        });
      }
    }, 200); // Update every 200ms
  }, 500); // 500ms queue delay
}

// ============================================================================
// Mock Response Handler
// ============================================================================

/**
 * Type-safe async mock response generator for development/browser testing.
 * Uses properly typed mock data factories instead of type assertions.
 * Supports configurable failure modes and latency simulation.
 *
 * The function uses a command-to-handler map pattern to ensure type safety
 * at compile time while still supporting the generic T return type required
 * by the invoke wrapper.
 */
async function getMockResponseAsync<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  // Use type-safe handler that returns unknown, then cast at boundaries
  const response = await getMockResponseInternalAsync(cmd, args);
  // The cast here is intentional - it's at the boundary where we know the
  // caller expects T but we've validated the mock data structure internally
  return response as T;
}

/**
 * Internal async handler that returns strongly-typed mock data.
 * Each case returns properly typed objects via factory functions.
 * Supports configurable failure modes for download, checksum, and job operations.
 */
async function getMockResponseInternalAsync(
  cmd: string,
  args?: Record<string, unknown>
): Promise<unknown> {
  switch (cmd) {
    case 'check_models_exist': {
      const models = (args?.models as [string, string][]) || [];
      const result: ModelFileInfo[] = models.map(([id, filename]) =>
        createMockModelFileInfo(id, filename)
      );
      return result;
    }

    case 'check_model_exists': {
      const modelId = typeof args?.modelId === 'string' ? args.modelId : 'unknown';
      const filename = typeof args?.filename === 'string' ? args.filename : 'unknown';
      const result: ModelFileInfo = createMockModelFileInfo(modelId, filename);
      return result;
    }

    case 'download_model': {
      logger.log('[Mock] Starting mock download for:', args?.modelId);
      const modelId = typeof args?.modelId === 'string' ? args.modelId : 'unknown';
      const expectedSize = typeof args?.expectedSize === 'number' ? args.expectedSize : 1000000000;
      simulateMockDownload(modelId, expectedSize);
      return 'C:\\mock\\models\\model.safetensors';
    }

    case 'cancel_model_download':
      logger.log('[Mock] Cancelling download:', args?.modelId);
      return undefined;

    case 'remove_model':
      logger.log('[Mock] Removing model:', args?.modelId);
      return undefined;

    case 'verify_model_checksum': {
      logger.log('[Mock] Verifying checksum for:', args?.modelId);
      const modelId = typeof args?.modelId === 'string' ? args.modelId : 'unknown';
      const filename = typeof args?.filename === 'string' ? args.filename : 'unknown';
      const expectedSha256 = typeof args?.expectedSha256 === 'string' ? args.expectedSha256 : '';

      // Check for simulated checksum failure
      if (shouldFail(mockFailureConfig.checksumFailRate)) {
        const errorMessage = 'Checksum verification failed: hash mismatch';
        logger.error('[Mock] Simulated checksum failure for:', modelId);
        const failedResult: ChecksumVerificationResult = {
          model_id: modelId,
          filename,
          is_valid: false,
          expected_sha256: expectedSha256,
          actual_sha256: 'corrupted_file_' + Math.random().toString(36).substring(2, 10),
          error: errorMessage,
        };
        return failedResult;
      }

      const result: ChecksumVerificationResult = createMockChecksumResult(
        modelId,
        filename,
        expectedSha256
      );
      return result;
    }

    case 'get_model_hash':
      logger.log('[Mock] Getting hash for:', args?.modelId);
      return 'mock_sha256_hash_0123456789abcdef';

    case 'get_installed_models': {
      const result: ModelFileInfo[] = [];
      return result;
    }

    case 'get_partial_downloads': {
      logger.log('[Mock] Getting partial downloads');
      const result: PartialDownloadInfo[] = [];
      return result;
    }

    case 'get_partial_download_info': {
      logger.log('[Mock] Getting partial download info for:', args?.modelId);
      return null;
    }

    case 'cleanup_partial_downloads': {
      logger.log('[Mock] Cleaning up partial downloads:', args?.modelId, args?.maxAgeSeconds);
      return 0;
    }

    case 'fetch_gpu_stats': {
      const result: RawGpuStats = createMockGpuStats();
      return result;
    }

    case 'check_sd_binary_installed':
      return false;

    case 'get_sd_binary_path':
      return 'Run in desktop mode (npm run tauri dev) to use this feature';

    case 'get_models_dir':
      return 'C:\\Users\\YourUser\\AppData\\Local\\GPU Hive\\models';

    case 'run_test_generation': {
      // Check for simulated job failure
      if (shouldFail(mockFailureConfig.jobFailRate)) {
        const errorMessages = [
          'CUDA out of memory: Tried to allocate 2.00 GiB',
          'Model inference timeout after 120 seconds',
          'GPU driver crash detected during generation',
          'Invalid prompt encoding: unsupported token sequence',
          'Inference worker disconnected unexpectedly',
        ];
        const errorMessage = errorMessages[Math.floor(Math.random() * errorMessages.length)];
        logger.error('[Mock] Simulated job failure:', errorMessage);
        throw new MockJobError(errorMessage);
      }
      throw new Error('Test generation requires running in desktop mode. Use: npm run tauri dev');
    }

    case 'execute_job':
    case 'run_inference':
    case 'process_job': {
      // Check for simulated job failure
      if (shouldFail(mockFailureConfig.jobFailRate)) {
        const jobId = typeof args?.jobId === 'string' ? args.jobId : undefined;
        const errorMessages = [
          'CUDA out of memory: Tried to allocate 4.00 GiB',
          'Job execution timeout after 300 seconds',
          'GPU driver error: NVML_ERROR_UNKNOWN',
          'Model loading failed: corrupted weights file',
          'Worker process crashed with exit code 1',
          'Inference failed: NaN detected in output tensor',
        ];
        const errorMessage = errorMessages[Math.floor(Math.random() * errorMessages.length)];
        logger.error('[Mock] Simulated job failure:', errorMessage, 'jobId:', jobId);
        throw new MockJobError(errorMessage, jobId);
      }
      // Default mock success response for job execution
      return { success: true, result: 'mock_job_result' };
    }

    case 'check_engine_installed': {
      const result: EngineStatus = createMockEngineStatus();
      return result;
    }

    case 'get_engine_download_info': {
      const result: EngineDownloadInfo = createMockEngineDownloadInfo();
      return result;
    }

    case 'download_engine': {
      logger.log('[Mock] Starting mock engine download with backend:', args?.backend);
      simulateMockEngineDownload();
      return 'C:\\mock\\GPUHive\\bin\\sd.exe';
    }

    case 'remove_engine':
      logger.log('[Mock] Removing engine');
      return undefined;

    case 'get_command_history': {
      const result: CommandLog[] = generateMockCommandHistory();
      return result;
    }

    case 'get_command_stats': {
      const history = generateMockCommandHistory();
      const result: CommandLogStats = createMockCommandLogStats(history);
      return result;
    }

    case 'clear_command_history':
      logger.log('[Mock] Clearing command history');
      return undefined;

    case 'get_log_level':
      return 'info';

    case 'is_json_logging_enabled':
      return false;

    case 'check_gaming_mode_expiration':
      // Mock: always return false (no expiration in mock mode)
      return false;

    // Playground commands for try-before-download feature
    case 'get_playground_estimate': {
      const modelId = typeof args?.modelId === 'string' ? args.modelId : 'unknown';
      logger.log('[Mock] Getting playground estimate for:', modelId);
      return {
        estimatedTimeMs: 3000 + Math.floor(Math.random() * 5000),
        estimatedCostCredits: 100 + Math.floor(Math.random() * 200),
        availableWorkers: 5 + Math.floor(Math.random() * 10),
        queuePosition: Math.floor(Math.random() * 3),
      };
    }

    case 'start_playground_generation': {
      const modelId = typeof args?.modelId === 'string' ? args.modelId : 'unknown';
      logger.log('[Mock] Starting playground generation for:', modelId);
      const generationId = 'pg_' + Math.random().toString(36).substring(2, 10);

      // Simulate the generation process
      simulateMockPlaygroundGeneration(generationId);

      return {
        generationId,
        estimate: {
          estimatedTimeMs: 4000,
          estimatedCostCredits: 150,
          availableWorkers: 8,
          queuePosition: 0,
        },
      };
    }

    case 'get_playground_status': {
      const generationId = typeof args?.generationId === 'string' ? args.generationId : 'unknown';
      const status = mockPlaygroundGenerations.get(generationId);
      if (!status) {
        return {
          status: 'failed',
          progress: 0,
          error: 'Generation not found',
        };
      }
      return status;
    }

    case 'get_playground_result': {
      const generationId = typeof args?.generationId === 'string' ? args.generationId : 'unknown';
      logger.log('[Mock] Getting playground result for:', generationId);
      return {
        id: generationId,
        modelId: 'mock-model-id',
        prompt: 'Mock generated prompt',
        imageUrl: 'https://placehold.co/512x512/1a1a2e/00d4ff?text=Generated',
        thumbnailUrl: 'https://placehold.co/256x256/1a1a2e/00d4ff?text=Thumb',
        generationParams: {
          prompt: 'Mock prompt',
          steps: 20,
          cfgScale: 7.5,
        },
        generationTimeMs: 3500 + Math.floor(Math.random() * 2000),
        costCredits: 150,
        workerInfo: {
          workerId: 'worker_' + Math.random().toString(36).substring(2, 6),
          region: 'us-east-1',
          gpuModel: 'NVIDIA RTX 4090',
        },
        createdAt: Date.now(),
      };
    }

    default:
      logger.warn('[Mock] Unknown command:', cmd);
      return undefined;
  }
}

/**
 * Generate mock command history with properly typed entries.
 */
function generateMockCommandHistory(): CommandLog[] {
  return Array.from({ length: 20 }, () => createMockCommandLog());
}

// Simulate engine download progress for mock mode with failure support
function simulateMockEngineDownload() {
  const total = 300_000_000; // 300MB
  let downloaded = 0;
  const chunkSize = total / 20;

  // Determine if this download will fail (and at what progress point)
  const willFail = shouldFail(mockFailureConfig.engineInstallFailRate);
  const failurePoint = willFail ? 0.3 + Math.random() * 0.5 : 1; // Fail between 30-80% progress

  const interval = setInterval(() => {
    downloaded += chunkSize;

    // Check for simulated failure
    if (willFail && downloaded / total >= failurePoint) {
      clearInterval(interval);
      const errorMessages = [
        'Network connection lost during download',
        'Server returned error 503: Service Unavailable',
        'Download timeout after 30 seconds of inactivity',
        'Disk write error: No space left on device',
        'SSL certificate verification failed',
      ];
      const errorMessage = errorMessages[Math.floor(Math.random() * errorMessages.length)];

      window.dispatchEvent(
        new CustomEvent('engine-download-progress', {
          detail: {
            downloaded_bytes: downloaded,
            total_bytes: total,
            speed_bps: 0,
            progress_percent: (downloaded / total) * 100,
            stage: 'error',
            message: errorMessage,
            error: errorMessage,
          },
        })
      );
      logger.error('[Mock] Simulated engine download failure:', errorMessage);
      return;
    }

    if (downloaded >= total * 0.95 && downloaded < total) {
      // Simulate extracting phase
      window.dispatchEvent(
        new CustomEvent('engine-download-progress', {
          detail: {
            downloaded_bytes: total,
            total_bytes: total,
            speed_bps: 0,
            progress_percent: 100,
            stage: 'extracting',
            message: 'Extracting binary...',
          },
        })
      );
    } else if (downloaded >= total) {
      downloaded = total;
      clearInterval(interval);

      // Complete
      window.dispatchEvent(
        new CustomEvent('engine-download-progress', {
          detail: {
            downloaded_bytes: total,
            total_bytes: total,
            speed_bps: 0,
            progress_percent: 100,
            stage: 'complete',
            message: 'Installation complete!',
          },
        })
      );
    } else {
      // Downloading
      window.dispatchEvent(
        new CustomEvent('engine-download-progress', {
          detail: {
            downloaded_bytes: downloaded,
            total_bytes: total,
            speed_bps: chunkSize * 2,
            progress_percent: (downloaded / total) * 100,
            stage: 'downloading',
            message: `Downloading... ${((downloaded / total) * 100).toFixed(1)}%`,
          },
        })
      );
    }
  }, 300);
}

// Simulate download progress for mock mode with failure support
function simulateMockDownload(modelId: string, totalSize: number) {
  const total = totalSize || 1000000000; // Default 1GB
  let downloaded = 0;
  const chunkSize = total / 20; // 20 chunks
  let isVerifying = false;

  // Determine if this download will fail (and at what progress point)
  const willFail = shouldFail(mockFailureConfig.downloadFailRate);
  const failurePoint = willFail ? 0.2 + Math.random() * 0.6 : 1; // Fail between 20-80% progress

  const interval = setInterval(() => {
    downloaded += chunkSize;

    // Check for simulated failure
    if (willFail && !isVerifying && downloaded / total >= failurePoint) {
      clearInterval(interval);
      const errorMessages = [
        'Network connection reset by peer',
        'HTTP 429: Too Many Requests - Rate limited',
        'Connection timed out after 60 seconds',
        'Server returned error 500: Internal Server Error',
        'DNS resolution failed for model repository',
        'Insufficient disk space to complete download',
      ];
      const errorMessage = errorMessages[Math.floor(Math.random() * errorMessages.length)];

      window.dispatchEvent(
        new CustomEvent('model-download-progress', {
          detail: {
            model_id: modelId,
            downloaded_bytes: downloaded,
            total_bytes: total,
            speed_bps: 0,
            progress_percent: (downloaded / total) * 100,
            status: 'error',
            error: errorMessage,
          },
        })
      );
      logger.error('[Mock] Simulated download failure for', modelId, ':', errorMessage);
      return;
    }

    if (downloaded >= total && !isVerifying) {
      downloaded = total;
      isVerifying = true;

      // Dispatch verifying event
      window.dispatchEvent(
        new CustomEvent('model-download-progress', {
          detail: {
            model_id: modelId,
            downloaded_bytes: total,
            total_bytes: total,
            speed_bps: 0,
            progress_percent: 100,
            status: 'verifying',
          },
        })
      );
    } else if (isVerifying) {
      clearInterval(interval);

      // Dispatch complete event after verification
      window.dispatchEvent(
        new CustomEvent('model-download-progress', {
          detail: {
            model_id: modelId,
            downloaded_bytes: total,
            total_bytes: total,
            speed_bps: 0,
            progress_percent: 100,
            status: 'complete',
          },
        })
      );
    } else {
      // Dispatch progress event
      window.dispatchEvent(
        new CustomEvent('model-download-progress', {
          detail: {
            model_id: modelId,
            downloaded_bytes: downloaded,
            total_bytes: total,
            speed_bps: chunkSize * 2,
            progress_percent: (downloaded / total) * 100,
            status: 'downloading',
          },
        })
      );
    }
  }, 500);
}
