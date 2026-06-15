import { createLogger } from '@/lib/logger';

const logger = createLogger('SafeStorage');

function isQuotaError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const name = err.name;
  // Chromium / WebView2 use 'QuotaExceededError', Firefox uses
  // 'NS_ERROR_DOM_QUOTA_REACHED'. The legacy DOMException codes 22 and 1014
  // cover older WebKit builds where the name is left as plain 'Error'.
  if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED') {
    return true;
  }
  const code = (err as { code?: unknown }).code;
  return code === 22 || code === 1014;
}

/**
 * Write a JSON-serialized array to localStorage with quota recovery.
 *
 * On QuotaExceededError, drops to the newest `trimTo` entries and retries
 * once. Returns the array that was actually persisted — which may be shorter
 * than `value` — so callers can mirror the trim into their in-memory state
 * instead of letting it drift from what is on disk.
 *
 * Returns `null` if persistence failed entirely (non-quota error, or the
 * retry also threw); callers should fall back to keeping the in-memory copy.
 */
export function safeWriteJsonArray<T>(key: string, value: T[], trimTo = 5): T[] | null {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return value;
  } catch (err) {
    if (!isQuotaError(err)) {
      logger.error(`Failed to write ${key} to localStorage:`, err);
      return null;
    }
    const trimmed = value.slice(0, Math.max(0, Math.min(trimTo, value.length)));
    logger.warn(
      `localStorage quota exceeded for ${key}; trimming ${value.length} -> ${trimmed.length} entries and retrying`
    );
    try {
      localStorage.setItem(key, JSON.stringify(trimmed));
      return trimmed;
    } catch (retryErr) {
      logger.error(
        `localStorage quota still exceeded for ${key} after trim; abandoning write`,
        retryErr
      );
      return null;
    }
  }
}
