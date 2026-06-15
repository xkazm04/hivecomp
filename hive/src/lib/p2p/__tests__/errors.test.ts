/**
 * P2P Error Handling Tests
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  P2PError,
  P2PErrorCode,
  P2PErrorSeverity,
  P2PRecoveryAction,
  ConnectionError,
  SecurityError,
  ProtocolError,
  TransferError,
  ErrorAggregator,
  createP2PError,
  withP2PErrorHandling,
} from '../errors';

describe('P2PError', () => {
  describe('constructor', () => {
    it('should create error with basic parameters', () => {
      const error = new P2PError('Test error', P2PErrorCode.CONNECTION_FAILED);

      expect(error.message).toBe('Test error');
      expect(error.code).toBe(P2PErrorCode.CONNECTION_FAILED);
      expect(error.name).toBe('P2PError');
      expect(error.timestamp).toBeLessThanOrEqual(Date.now());
    });

    it('should infer severity from error code', () => {
      const connectionError = new P2PError('', P2PErrorCode.CONNECTION_TIMEOUT);
      expect(connectionError.severity).toBe(P2PErrorSeverity.WARNING);

      const cryptoError = new P2PError('', P2PErrorCode.CRYPTO_INIT_FAILED);
      expect(cryptoError.severity).toBe(P2PErrorSeverity.CRITICAL);

      const protocolError = new P2PError('', P2PErrorCode.INVALID_MESSAGE);
      expect(protocolError.severity).toBe(P2PErrorSeverity.ERROR);
    });

    it('should infer recovery action from error code', () => {
      const connectionError = new P2PError('', P2PErrorCode.CONNECTION_FAILED);
      expect(connectionError.recoveryAction).toBe(P2PRecoveryAction.RECONNECT);

      const securityError = new P2PError('', P2PErrorCode.ENCRYPTION_FAILED);
      expect(securityError.recoveryAction).toBe(P2PRecoveryAction.ABORT);

      const protocolError = new P2PError('', P2PErrorCode.INVALID_MESSAGE);
      expect(protocolError.recoveryAction).toBe(P2PRecoveryAction.RETRY);
    });

    it('should infer retryable from error code', () => {
      const retryableError = new P2PError('', P2PErrorCode.CONNECTION_TIMEOUT);
      expect(retryableError.retryable).toBe(true);

      const nonRetryableError = new P2PError('', P2PErrorCode.CRYPTO_INIT_FAILED);
      expect(nonRetryableError.retryable).toBe(false);
    });

    it('should accept custom options', () => {
      const cause = new Error('Original error');
      const error = new P2PError('Test', P2PErrorCode.CONNECTION_FAILED, {
        severity: P2PErrorSeverity.CRITICAL,
        recoveryAction: P2PRecoveryAction.ABORT,
        retryable: false,
        context: { jobId: 'job-123' },
        cause,
      });

      expect(error.severity).toBe(P2PErrorSeverity.CRITICAL);
      expect(error.recoveryAction).toBe(P2PRecoveryAction.ABORT);
      expect(error.retryable).toBe(false);
      expect(error.context).toEqual({ jobId: 'job-123' });
      expect(error.cause).toBe(cause);
    });
  });

  describe('toJSON', () => {
    it('should serialize to plain object', () => {
      const error = new P2PError('Test error', P2PErrorCode.CONNECTION_FAILED, {
        context: { test: true },
      });

      const json = error.toJSON();

      expect(json.name).toBe('P2PError');
      expect(json.message).toBe('Test error');
      expect(json.code).toBe(P2PErrorCode.CONNECTION_FAILED);
      expect(json.context).toEqual({ test: true });
      expect(typeof json.timestamp).toBe('number');
    });
  });
});

describe('Specific Error Classes', () => {
  describe('ConnectionError', () => {
    it('should default to RECONNECT recovery action', () => {
      const error = new ConnectionError('Connection lost');
      expect(error.name).toBe('ConnectionError');
      expect(error.code).toBe(P2PErrorCode.CONNECTION_FAILED);
      expect(error.recoveryAction).toBe(P2PRecoveryAction.RECONNECT);
    });

    it('should accept custom error code', () => {
      const error = new ConnectionError('Timeout', P2PErrorCode.CONNECTION_TIMEOUT);
      expect(error.code).toBe(P2PErrorCode.CONNECTION_TIMEOUT);
    });
  });

  describe('SecurityError', () => {
    it('should be critical and non-retryable', () => {
      const error = new SecurityError('Decryption failed');
      expect(error.name).toBe('SecurityError');
      expect(error.severity).toBe(P2PErrorSeverity.CRITICAL);
      expect(error.recoveryAction).toBe(P2PRecoveryAction.ABORT);
      expect(error.retryable).toBe(false);
    });
  });

  describe('ProtocolError', () => {
    it('should suggest retry', () => {
      const error = new ProtocolError('Invalid message format');
      expect(error.name).toBe('ProtocolError');
      expect(error.recoveryAction).toBe(P2PRecoveryAction.RETRY);
    });
  });

  describe('TransferError', () => {
    it('should handle transfer failures', () => {
      const error = new TransferError('Transfer interrupted');
      expect(error.name).toBe('TransferError');
    });
  });
});

describe('ErrorAggregator', () => {
  let aggregator: ErrorAggregator;

  beforeEach(() => {
    aggregator = new ErrorAggregator(10);
  });

  describe('record', () => {
    it('should record errors', () => {
      const error = new P2PError('Test', P2PErrorCode.CONNECTION_FAILED);
      aggregator.record(error);

      expect(aggregator.getAll()).toHaveLength(1);
      expect(aggregator.getAll()[0]).toBe(error);
    });

    it('should trim old errors when max reached', () => {
      for (let i = 0; i < 15; i++) {
        aggregator.record(new P2PError(`Error ${i}`, P2PErrorCode.CONNECTION_FAILED));
      }

      expect(aggregator.getAll()).toHaveLength(10);
      expect(aggregator.getAll()[0].message).toBe('Error 5');
    });
  });

  describe('getByCode', () => {
    it('should filter by error code', () => {
      aggregator.record(new P2PError('', P2PErrorCode.CONNECTION_FAILED));
      aggregator.record(new P2PError('', P2PErrorCode.ENCRYPTION_FAILED));
      aggregator.record(new P2PError('', P2PErrorCode.CONNECTION_FAILED));

      const connectionErrors = aggregator.getByCode(P2PErrorCode.CONNECTION_FAILED);
      expect(connectionErrors).toHaveLength(2);
    });
  });

  describe('getBySeverity', () => {
    it('should filter by severity', () => {
      aggregator.record(new P2PError('', P2PErrorCode.CONNECTION_TIMEOUT)); // WARNING
      aggregator.record(new P2PError('', P2PErrorCode.CRYPTO_INIT_FAILED)); // CRITICAL
      aggregator.record(new P2PError('', P2PErrorCode.INVALID_MESSAGE)); // ERROR

      const warnings = aggregator.getBySeverity(P2PErrorSeverity.WARNING);
      expect(warnings).toHaveLength(1);

      const critical = aggregator.getBySeverity(P2PErrorSeverity.CRITICAL);
      expect(critical).toHaveLength(1);
    });
  });

  describe('getRecent', () => {
    it('should return errors within time window', () => {
      aggregator.record(new P2PError('Recent', P2PErrorCode.CONNECTION_FAILED));

      const recent = aggregator.getRecent(60000);
      expect(recent).toHaveLength(1);
    });
  });

  describe('getFrequency', () => {
    it('should count errors of a specific code', () => {
      aggregator.record(new P2PError('', P2PErrorCode.CONNECTION_FAILED));
      aggregator.record(new P2PError('', P2PErrorCode.CONNECTION_FAILED));
      aggregator.record(new P2PError('', P2PErrorCode.CONNECTION_FAILED));

      expect(aggregator.getFrequency(P2PErrorCode.CONNECTION_FAILED)).toBe(3);
    });
  });

  describe('isThresholdExceeded', () => {
    it('should detect when threshold exceeded', () => {
      for (let i = 0; i < 5; i++) {
        aggregator.record(new P2PError('', P2PErrorCode.CONNECTION_FAILED));
      }

      expect(aggregator.isThresholdExceeded(P2PErrorCode.CONNECTION_FAILED, 3)).toBe(true);
      expect(aggregator.isThresholdExceeded(P2PErrorCode.CONNECTION_FAILED, 10)).toBe(false);
    });
  });

  describe('onError', () => {
    it('should notify handlers for specific codes', () => {
      const handler = vi.fn();
      aggregator.onError(P2PErrorCode.CONNECTION_FAILED, handler);

      const error = new P2PError('', P2PErrorCode.CONNECTION_FAILED);
      aggregator.record(error);

      expect(handler).toHaveBeenCalledWith(error);
    });

    it('should return unsubscribe function', () => {
      const handler = vi.fn();
      const unsubscribe = aggregator.onError(P2PErrorCode.CONNECTION_FAILED, handler);

      unsubscribe();

      aggregator.record(new P2PError('', P2PErrorCode.CONNECTION_FAILED));
      expect(handler).not.toHaveBeenCalled();
    });
  });

  describe('onAnyError', () => {
    it('should notify global handlers for all errors', () => {
      const handler = vi.fn();
      aggregator.onAnyError(handler);

      aggregator.record(new P2PError('', P2PErrorCode.CONNECTION_FAILED));
      aggregator.record(new P2PError('', P2PErrorCode.ENCRYPTION_FAILED));

      expect(handler).toHaveBeenCalledTimes(2);
    });
  });

  describe('clear', () => {
    it('should remove all errors', () => {
      aggregator.record(new P2PError('', P2PErrorCode.CONNECTION_FAILED));
      aggregator.record(new P2PError('', P2PErrorCode.ENCRYPTION_FAILED));

      aggregator.clear();

      expect(aggregator.getAll()).toHaveLength(0);
    });
  });
});

describe('createP2PError', () => {
  it('should return P2PError unchanged', () => {
    const original = new P2PError('Test', P2PErrorCode.CONNECTION_FAILED);
    const result = createP2PError(original, P2PErrorCode.INVALID_MESSAGE);
    expect(result).toBe(original);
  });

  it('should wrap standard Error', () => {
    const original = new Error('Standard error');
    const result = createP2PError(original, P2PErrorCode.CONNECTION_FAILED);

    expect(result).toBeInstanceOf(P2PError);
    expect(result.message).toBe('Standard error');
    expect(result.code).toBe(P2PErrorCode.CONNECTION_FAILED);
    expect(result.cause).toBe(original);
  });

  it('should convert unknown values to string', () => {
    const result = createP2PError('string error', P2PErrorCode.CONNECTION_FAILED);
    expect(result.message).toBe('string error');
  });
});

describe('withP2PErrorHandling', () => {
  it('should return successful result', async () => {
    const result = await withP2PErrorHandling(
      () => Promise.resolve('success'),
      P2PErrorCode.CONNECTION_FAILED
    );

    expect(result).toBe('success');
  });

  it('should wrap errors with P2PError', async () => {
    await expect(
      withP2PErrorHandling(
        () => Promise.reject(new Error('Failed')),
        P2PErrorCode.CONNECTION_FAILED
      )
    ).rejects.toBeInstanceOf(P2PError);
  });
});
