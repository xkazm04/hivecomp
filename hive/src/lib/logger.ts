// Centralized logger utility with log levels, prefixes, and environment-based filtering
// NOTE: Per ESLint rules, only console.warn and console.error are allowed.
// Debug/info/log levels are mapped to console.warn with level prefixes.

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

interface LoggerConfig {
  level: LogLevel;
  enabled: boolean;
  prefix?: string;
}

const LOG_LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

// Determine if we're in development mode
const isDevelopment = (): boolean => {
  return import.meta.env.DEV || import.meta.env.MODE === 'development';
};

// Default configuration based on environment
const defaultConfig: LoggerConfig = {
  level: isDevelopment() ? 'debug' : 'warn',
  enabled: true,
};

let globalConfig: LoggerConfig = { ...defaultConfig };

/**
 * Configure the global logger settings
 */
export function configureLogger(config: Partial<LoggerConfig>): void {
  globalConfig = { ...globalConfig, ...config };
}

/**
 * Get the current logger configuration
 */
export function getLoggerConfig(): LoggerConfig {
  return { ...globalConfig };
}

/**
 * Check if a log level should be output based on current config
 */
function shouldLog(level: LogLevel): boolean {
  if (!globalConfig.enabled) return false;
  return LOG_LEVEL_PRIORITY[level] >= LOG_LEVEL_PRIORITY[globalConfig.level];
}

/**
 * Format the log prefix with optional module name
 */
function formatPrefix(module?: string): string {
  const parts: string[] = [];
  if (globalConfig.prefix) parts.push(globalConfig.prefix);
  if (module) parts.push(module);
  return parts.length > 0 ? `[${parts.join(':')}]` : '';
}

/**
 * Create a logger instance with an optional module prefix
 */
export function createLogger(module?: string) {
  const prefix = formatPrefix(module);

  return {
    debug: (...args: unknown[]): void => {
      if (shouldLog('debug')) {
        // ESLint only allows console.warn/error, so debug uses warn with level prefix
        const levelPrefix = '[DEBUG]';
        if (prefix) {
          console.warn(levelPrefix, prefix, ...args);
        } else {
          console.warn(levelPrefix, ...args);
        }
      }
    },

    info: (...args: unknown[]): void => {
      if (shouldLog('info')) {
        // ESLint only allows console.warn/error, so info uses warn with level prefix
        const levelPrefix = '[INFO]';
        if (prefix) {
          console.warn(levelPrefix, prefix, ...args);
        } else {
          console.warn(levelPrefix, ...args);
        }
      }
    },

    log: (...args: unknown[]): void => {
      if (shouldLog('info')) {
        // ESLint only allows console.warn/error, so log uses warn with level prefix
        const levelPrefix = '[LOG]';
        if (prefix) {
          console.warn(levelPrefix, prefix, ...args);
        } else {
          console.warn(levelPrefix, ...args);
        }
      }
    },

    warn: (...args: unknown[]): void => {
      if (shouldLog('warn')) {
        const levelPrefix = '[WARN]';
        if (prefix) {
          console.warn(levelPrefix, prefix, ...args);
        } else {
          console.warn(levelPrefix, ...args);
        }
      }
    },

    error: (...args: unknown[]): void => {
      if (shouldLog('error')) {
        const levelPrefix = '[ERROR]';
        if (prefix) {
          console.error(levelPrefix, prefix, ...args);
        } else {
          console.error(levelPrefix, ...args);
        }
      }
    },
  };
}

// Default logger instance for quick usage
export const logger = createLogger();

// Pre-configured loggers for common modules
export const storeLogger = createLogger('Store');
export const tauriLogger = createLogger('Tauri');
export const componentLogger = createLogger('Component');
export const networkLogger = createLogger('Network');
