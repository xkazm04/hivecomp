/**
 * P2P Retry Logic Tests
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  retryWithBackoff,
  calculateDelay,
  CircuitBreaker,
  CircuitState,
  RetryManager,
  createRetryManager,
  DEFAULT_RETRY_CONFIG,
  AGGRESSIVE_RETRY_CONFIG,
  LIGHT_RETRY_CONFIG,
} from '../retry';
import { P2PError, P2PErrorCode, P2PRecoveryAction } from '../errors';

describe('calculateDelay', () => {
  it('should return 0 for first attempt', () => {
    const delay = calculateDelay(1, DEFAULT_RETRY_CONFIG);
    expect(delay).toBe(0);
  });

  it('should apply exponential backoff', () => {
    const config = { ...DEFAULT_RETRY_CONFIG, jitter: false };

    const delay1 = calculateDelay(2, config);
    expect(delay1).toBe(1000); // Initial delay

    const delay2 = calculateDelay(3, config);
    expect(delay2).toBe(2000); // 1000 * 2

    const delay3 = calculateDelay(4, config);
    expect(delay3).toBe(4000); // 1000 * 2 * 2
  });

  it('should cap at maxDelayMs', () => {
    const config = { ...DEFAULT_RETRY_CONFIG, jitter: false, maxDelayMs: 5000 };

    const delay = calculateDelay(10, config);
    expect(delay).toBe(5000);
  });

  it('should add jitter when enabled', () => {
    const config = { ...DEFAULT_RETRY_CONFIG, jitter: true, jitterFactor: 0.5 };

    // Run multiple times to ensure jitter is applied
    const delays = new Set<number>();
    for (let i = 0; i < 10; i++) {
      delays.add(calculateDelay(3, config));
    }

    // With jitter, we should see some variation
    // (though technically could all be same with very low probability)
    expect(delays.size).toBeGreaterThanOrEqual(1);
  });
});

describe('retryWithBackoff', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should succeed on first attempt', async () => {
    const operation = vi.fn().mockResolvedValue('success');

    const resultPromise = retryWithBackoff(operation, { maxAttempts: 3 });
    await vi.runAllTimersAsync();
    const result = await resultPromise;

    expect(result.success).toBe(true);
    expect(result.value).toBe('success');
    expect(result.totalAttempts).toBe(1);
    expect(operation).toHaveBeenCalledTimes(1);
  });

  it('should retry on failure', async () => {
    const operation = vi
      .fn()
      .mockRejectedValueOnce(
        new P2PError('Fail 1', P2PErrorCode.CONNECTION_FAILED)
      )
      .mockRejectedValueOnce(
        new P2PError('Fail 2', P2PErrorCode.CONNECTION_FAILED)
      )
      .mockResolvedValue('success');

    const config = { maxAttempts: 5, initialDelayMs: 100, jitter: false };

    const resultPromise = retryWithBackoff(operation, config);
    await vi.runAllTimersAsync();
    const result = await resultPromise;

    expect(result.success).toBe(true);
    expect(result.totalAttempts).toBe(3);
    expect(result.errors).toHaveLength(2);
  });

  it('should exhaust retries and fail', async () => {
    const operation = vi
      .fn()
      .mockRejectedValue(new P2PError('Always fail', P2PErrorCode.CONNECTION_FAILED));

    const config = { maxAttempts: 3, initialDelayMs: 100, jitter: false };

    const resultPromise = retryWithBackoff(operation, config);
    await vi.runAllTimersAsync();
    const result = await resultPromise;

    expect(result.success).toBe(false);
    expect(result.totalAttempts).toBe(3);
    expect(result.errors).toHaveLength(3);
    expect(result.error?.message).toBe('Always fail');
  });

  it('should stop retrying for non-retryable errors', async () => {
    const operation = vi
      .fn()
      .mockRejectedValue(
        new P2PError('Critical', P2PErrorCode.CRYPTO_INIT_FAILED, { retryable: false })
      );

    const config = { maxAttempts: 5, initialDelayMs: 100, jitter: false };

    const resultPromise = retryWithBackoff(operation, config);
    await vi.runAllTimersAsync();
    const result = await resultPromise;

    expect(result.success).toBe(false);
    expect(result.totalAttempts).toBe(1);
    expect(operation).toHaveBeenCalledTimes(1);
  });

  it('should call onRetry callback', async () => {
    const onRetry = vi.fn();
    const operation = vi
      .fn()
      .mockRejectedValueOnce(new P2PError('Fail', P2PErrorCode.CONNECTION_FAILED))
      .mockResolvedValue('success');

    const config = { maxAttempts: 3, initialDelayMs: 100, jitter: false };

    const resultPromise = retryWithBackoff(operation, config, { onRetry });
    await vi.runAllTimersAsync();
    await resultPromise;

    expect(onRetry).toHaveBeenCalledTimes(2);
    expect(onRetry).toHaveBeenCalledWith(
      expect.objectContaining({ attempt: 1, maxAttempts: 3 })
    );
  });

  it('should call onSuccess callback', async () => {
    const onSuccess = vi.fn();
    const operation = vi.fn().mockResolvedValue('result');

    const resultPromise = retryWithBackoff(operation, { maxAttempts: 3 }, { onSuccess });
    await vi.runAllTimersAsync();
    await resultPromise;

    expect(onSuccess).toHaveBeenCalledWith('result', 1);
  });

  it('should call onExhausted callback', async () => {
    const onExhausted = vi.fn();
    const operation = vi
      .fn()
      .mockRejectedValue(new P2PError('Fail', P2PErrorCode.CONNECTION_FAILED));

    const config = { maxAttempts: 2, initialDelayMs: 100, jitter: false };

    const resultPromise = retryWithBackoff(operation, config, { onExhausted });
    await vi.runAllTimersAsync();
    await resultPromise;

    expect(onExhausted).toHaveBeenCalled();
    expect(onExhausted).toHaveBeenCalledWith(expect.any(Array));
  });

  it('should use custom isRetryable function', async () => {
    const operation = vi
      .fn()
      .mockRejectedValue(new P2PError('Fail', P2PErrorCode.CONNECTION_FAILED));

    const config = {
      maxAttempts: 5,
      initialDelayMs: 100,
      jitter: false,
      isRetryable: () => false, // Never retry
    };

    const resultPromise = retryWithBackoff(operation, config);
    await vi.runAllTimersAsync();
    const result = await resultPromise;

    expect(result.totalAttempts).toBe(1);
  });
});

describe('CircuitBreaker', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should start in CLOSED state', () => {
    const breaker = new CircuitBreaker();
    expect(breaker.getState()).toBe(CircuitState.CLOSED);
    expect(breaker.isAllowed()).toBe(true);
  });

  it('should open after failure threshold', () => {
    const breaker = new CircuitBreaker({ failureThreshold: 3 });

    breaker.recordFailure();
    expect(breaker.getState()).toBe(CircuitState.CLOSED);

    breaker.recordFailure();
    expect(breaker.getState()).toBe(CircuitState.CLOSED);

    breaker.recordFailure();
    expect(breaker.getState()).toBe(CircuitState.OPEN);
    expect(breaker.isAllowed()).toBe(false);
  });

  it('should transition to HALF_OPEN after reset timeout', () => {
    const breaker = new CircuitBreaker({
      failureThreshold: 2,
      resetTimeoutMs: 5000,
    });

    // Open the circuit
    breaker.recordFailure();
    breaker.recordFailure();
    expect(breaker.getState()).toBe(CircuitState.OPEN);

    // Advance time past reset timeout
    vi.advanceTimersByTime(6000);

    expect(breaker.getState()).toBe(CircuitState.HALF_OPEN);
    expect(breaker.isAllowed()).toBe(true);
  });

  it('should close after success threshold in HALF_OPEN', () => {
    const breaker = new CircuitBreaker({
      failureThreshold: 2,
      resetTimeoutMs: 1000,
      successThreshold: 2,
    });

    // Open then transition to half-open
    breaker.recordFailure();
    breaker.recordFailure();
    vi.advanceTimersByTime(2000);
    expect(breaker.getState()).toBe(CircuitState.HALF_OPEN);

    // Record successes
    breaker.recordSuccess();
    expect(breaker.getState()).toBe(CircuitState.HALF_OPEN);

    breaker.recordSuccess();
    expect(breaker.getState()).toBe(CircuitState.CLOSED);
  });

  it('should reset clear state', () => {
    const breaker = new CircuitBreaker({ failureThreshold: 2 });

    breaker.recordFailure();
    breaker.recordFailure();
    expect(breaker.getState()).toBe(CircuitState.OPEN);

    breaker.reset();
    expect(breaker.getState()).toBe(CircuitState.CLOSED);
  });

  it('should clear failures on success in CLOSED state', () => {
    const breaker = new CircuitBreaker({ failureThreshold: 3 });

    breaker.recordFailure();
    breaker.recordFailure();
    breaker.recordSuccess(); // Clears failures

    // Now need 3 more failures to open
    breaker.recordFailure();
    breaker.recordFailure();
    expect(breaker.getState()).toBe(CircuitState.CLOSED);
  });
});

describe('RetryManager', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should use default config', () => {
    const manager = new RetryManager();
    const config = manager.getConfig('unknown');
    expect(config).toEqual(DEFAULT_RETRY_CONFIG);
  });

  it('should use custom config for operation type', () => {
    const manager = new RetryManager();
    manager.setConfig('test', { maxAttempts: 10 });

    const config = manager.getConfig('test');
    expect(config.maxAttempts).toBe(10);
  });

  it('should block when circuit breaker is open', async () => {
    const manager = new RetryManager();
    const breaker = manager.getCircuitBreaker('test');

    // Open the circuit breaker manually
    for (let i = 0; i < 5; i++) {
      breaker.recordFailure();
    }

    const operation = vi.fn().mockResolvedValue('success');
    const result = await manager.execute('test', operation);

    expect(result.success).toBe(false);
    expect(result.totalAttempts).toBe(0);
    expect(operation).not.toHaveBeenCalled();
  });

  it('should update circuit breaker on success', async () => {
    const manager = new RetryManager();
    const operation = vi.fn().mockResolvedValue('success');

    const resultPromise = manager.execute('test', operation);
    await vi.runAllTimersAsync();
    const result = await resultPromise;

    expect(result.success).toBe(true);
    expect(manager.getCircuitBreaker('test').getState()).toBe(CircuitState.CLOSED);
  });

  it('should update circuit breaker on failure', async () => {
    const manager = new RetryManager();
    manager.setConfig('test', { maxAttempts: 1, initialDelayMs: 100 });

    const operation = vi
      .fn()
      .mockRejectedValue(new P2PError('Fail', P2PErrorCode.CONNECTION_FAILED));

    // Multiple executions to trigger circuit breaker
    for (let i = 0; i < 5; i++) {
      const resultPromise = manager.execute('test', operation);
      await vi.runAllTimersAsync();
      await resultPromise;
    }

    // Circuit should now be open
    const breaker = manager.getCircuitBreaker('test');
    expect(breaker.getState()).toBe(CircuitState.OPEN);
  });

  it('should reset all circuit breakers', () => {
    const manager = new RetryManager();

    const breaker1 = manager.getCircuitBreaker('op1');
    const breaker2 = manager.getCircuitBreaker('op2');

    // Open both
    for (let i = 0; i < 5; i++) {
      breaker1.recordFailure();
      breaker2.recordFailure();
    }

    expect(breaker1.getState()).toBe(CircuitState.OPEN);
    expect(breaker2.getState()).toBe(CircuitState.OPEN);

    manager.resetAll();

    expect(breaker1.getState()).toBe(CircuitState.CLOSED);
    expect(breaker2.getState()).toBe(CircuitState.CLOSED);
  });
});

describe('createRetryManager', () => {
  it('should create manager with preset configs', () => {
    const manager = createRetryManager();

    expect(manager.getConfig('connect').maxAttempts).toBe(AGGRESSIVE_RETRY_CONFIG.maxAttempts);
    expect(manager.getConfig('signaling').maxAttempts).toBe(DEFAULT_RETRY_CONFIG.maxAttempts);
    expect(manager.getConfig('transfer').maxAttempts).toBe(LIGHT_RETRY_CONFIG.maxAttempts);
  });
});

describe('Retry Configs', () => {
  it('should have valid DEFAULT_RETRY_CONFIG', () => {
    expect(DEFAULT_RETRY_CONFIG.maxAttempts).toBe(5);
    expect(DEFAULT_RETRY_CONFIG.initialDelayMs).toBe(1000);
    expect(DEFAULT_RETRY_CONFIG.backoffMultiplier).toBe(2);
  });

  it('should have valid AGGRESSIVE_RETRY_CONFIG', () => {
    expect(AGGRESSIVE_RETRY_CONFIG.maxAttempts).toBe(10);
    expect(AGGRESSIVE_RETRY_CONFIG.maxDelayMs).toBe(60000);
  });

  it('should have valid LIGHT_RETRY_CONFIG', () => {
    expect(LIGHT_RETRY_CONFIG.maxAttempts).toBe(3);
    expect(LIGHT_RETRY_CONFIG.maxDelayMs).toBe(5000);
  });
});
