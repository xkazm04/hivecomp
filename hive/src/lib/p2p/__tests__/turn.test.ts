/**
 * TURN Credential Tests
 *
 * Tests for TURN credential generation and validation.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  generateTurnUsername,
  parseTurnUsername,
  isTurnCredentialExpired,
  shouldRefreshTurnCredentials,
  toRTCIceServer,
  buildIceServerList,
  TURN_CREDENTIAL_TTL,
  DEFAULT_STUN_SERVERS,
  ICE_CANDIDATE_PRIORITIES,
  CONNECTION_TIMEOUTS,
  type TurnCredentialResponse,
} from '@/types/p2p/turn';

describe('TURN Credentials', () => {
  describe('generateTurnUsername', () => {
    it('should generate username in correct format', () => {
      const username = generateTurnUsername('job-123');

      // Format: "{timestamp}:job_{job_id}"
      expect(username).toMatch(/^\d+:job_job-123$/);
    });

    it('should include future expiry timestamp', () => {
      const now = Math.floor(Date.now() / 1000);
      const username = generateTurnUsername('test');

      const parsed = parseTurnUsername(username);
      expect(parsed).not.toBeNull();
      expect(parsed!.expiresAt).toBeGreaterThan(now);
    });

    it('should use custom TTL', () => {
      const now = Math.floor(Date.now() / 1000);
      const customTtl = 7200; // 2 hours
      const username = generateTurnUsername('test', customTtl);

      const parsed = parseTurnUsername(username);
      expect(parsed!.expiresAt).toBeGreaterThan(now + customTtl - 5);
      expect(parsed!.expiresAt).toBeLessThan(now + customTtl + 5);
    });
  });

  describe('parseTurnUsername', () => {
    it('should parse valid username', () => {
      const username = '1704067200:job_my-job-id';
      const parsed = parseTurnUsername(username);

      expect(parsed).not.toBeNull();
      expect(parsed!.expiresAt).toBe(1704067200);
      expect(parsed!.jobId).toBe('my-job-id');
    });

    it('should handle job IDs with special characters', () => {
      const username = '1704067200:job_test-job_123-abc';
      const parsed = parseTurnUsername(username);

      expect(parsed).not.toBeNull();
      expect(parsed!.jobId).toBe('test-job_123-abc');
    });

    it('should return null for invalid format', () => {
      expect(parseTurnUsername('invalid')).toBeNull();
      expect(parseTurnUsername('')).toBeNull();
      expect(parseTurnUsername('abc:job_123')).toBeNull();
      expect(parseTurnUsername('123:invalid_123')).toBeNull();
    });
  });

  describe('isTurnCredentialExpired', () => {
    it('should return false for valid credentials', () => {
      const credentials: TurnCredentialResponse = {
        username: 'test',
        credential: 'cred',
        ttl: 3600,
        urls: ['turn:example.com'],
        expires_at: Math.floor(Date.now() / 1000) + 3600, // 1 hour from now
      };

      expect(isTurnCredentialExpired(credentials)).toBe(false);
    });

    it('should return true for expired credentials', () => {
      const credentials: TurnCredentialResponse = {
        username: 'test',
        credential: 'cred',
        ttl: 3600,
        urls: ['turn:example.com'],
        expires_at: Math.floor(Date.now() / 1000) - 60, // 1 minute ago
      };

      expect(isTurnCredentialExpired(credentials)).toBe(true);
    });
  });

  describe('shouldRefreshTurnCredentials', () => {
    it('should return false when far from expiry', () => {
      const credentials: TurnCredentialResponse = {
        username: 'test',
        credential: 'cred',
        ttl: 3600,
        urls: ['turn:example.com'],
        expires_at: Math.floor(Date.now() / 1000) + 3600, // 1 hour from now
      };

      expect(shouldRefreshTurnCredentials(credentials)).toBe(false);
    });

    it('should return true within 5 minutes of expiry', () => {
      const credentials: TurnCredentialResponse = {
        username: 'test',
        credential: 'cred',
        ttl: 3600,
        urls: ['turn:example.com'],
        expires_at: Math.floor(Date.now() / 1000) + 180, // 3 minutes from now
      };

      expect(shouldRefreshTurnCredentials(credentials)).toBe(true);
    });

    it('should return true for expired credentials', () => {
      const credentials: TurnCredentialResponse = {
        username: 'test',
        credential: 'cred',
        ttl: 3600,
        urls: ['turn:example.com'],
        expires_at: Math.floor(Date.now() / 1000) - 60,
      };

      expect(shouldRefreshTurnCredentials(credentials)).toBe(true);
    });
  });

  describe('toRTCIceServer', () => {
    it('should convert credentials to RTCIceServer', () => {
      const credentials: TurnCredentialResponse = {
        username: 'user123',
        credential: 'pass456',
        ttl: 3600,
        urls: ['turn:turn.example.com:3478', 'turns:turn.example.com:5349'],
        expires_at: Date.now() / 1000 + 3600,
      };

      const iceServer = toRTCIceServer(credentials);

      expect(iceServer.urls).toEqual(credentials.urls);
      expect(iceServer.username).toBe('user123');
      expect(iceServer.credential).toBe('pass456');
    });
  });

  describe('buildIceServerList', () => {
    it('should include STUN servers', () => {
      const servers = buildIceServerList(DEFAULT_STUN_SERVERS);

      expect(servers.length).toBe(DEFAULT_STUN_SERVERS.length);
      expect(servers[0].urls).toBe(DEFAULT_STUN_SERVERS[0]);
    });

    it('should include TURN credentials when provided', () => {
      const turnCreds: TurnCredentialResponse = {
        username: 'user',
        credential: 'pass',
        ttl: 3600,
        urls: ['turn:turn.example.com'],
        expires_at: Math.floor(Date.now() / 1000) + 3600,
      };

      const servers = buildIceServerList(DEFAULT_STUN_SERVERS, turnCreds);

      expect(servers.length).toBe(DEFAULT_STUN_SERVERS.length + 1);
      expect(servers[servers.length - 1].username).toBe('user');
    });

    it('should not include expired TURN credentials', () => {
      const expiredCreds: TurnCredentialResponse = {
        username: 'user',
        credential: 'pass',
        ttl: 3600,
        urls: ['turn:turn.example.com'],
        expires_at: Math.floor(Date.now() / 1000) - 60, // Expired
      };

      const servers = buildIceServerList(DEFAULT_STUN_SERVERS, expiredCreds);

      expect(servers.length).toBe(DEFAULT_STUN_SERVERS.length);
    });
  });

  describe('Constants', () => {
    it('should have correct TTL', () => {
      expect(TURN_CREDENTIAL_TTL).toBe(3600); // 1 hour
    });

    it('should have default STUN servers', () => {
      expect(DEFAULT_STUN_SERVERS.length).toBeGreaterThan(0);
      expect(DEFAULT_STUN_SERVERS[0]).toMatch(/^stun:/);
    });

    it('should have correct ICE priorities', () => {
      expect(ICE_CANDIDATE_PRIORITIES.host).toBeGreaterThan(ICE_CANDIDATE_PRIORITIES.srflx);
      expect(ICE_CANDIDATE_PRIORITIES.srflx).toBeGreaterThan(ICE_CANDIDATE_PRIORITIES.relay);
      expect(ICE_CANDIDATE_PRIORITIES.relay).toBe(0);
    });

    it('should have reasonable connection timeouts', () => {
      expect(CONNECTION_TIMEOUTS.GATHERING_TIMEOUT).toBe(5000);
      expect(CONNECTION_TIMEOUTS.CONNECTION_TIMEOUT).toBe(15000);
      expect(CONNECTION_TIMEOUTS.MAX_RETRIES).toBe(3);
    });
  });
});
