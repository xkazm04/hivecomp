/**
 * P2P Connection Tests
 *
 * Tests for connection state, health evaluation, and transfer tracking.
 */

import { describe, it, expect } from 'vitest';
import {
  P2PConnectionState,
  ICEConnectionType,
  DEFAULT_P2P_CONFIG,
  getConnectionType,
  calculateTransferProgress,
  evaluateConnectionHealth,
  type P2PConnectionStats,
  type P2PTransferState,
} from '@/types/p2p/connection';

describe('P2P Connection', () => {
  describe('getConnectionType', () => {
    it('should return HOST for direct connections', () => {
      expect(getConnectionType('host', 'host')).toBe(ICEConnectionType.HOST);
    });

    it('should return SRFLX for STUN-assisted connections', () => {
      expect(getConnectionType('srflx', 'host')).toBe(ICEConnectionType.SRFLX);
      expect(getConnectionType('host', 'srflx')).toBe(ICEConnectionType.SRFLX);
    });

    it('should return PRFLX for peer reflexive connections', () => {
      expect(getConnectionType('prflx', 'host')).toBe(ICEConnectionType.PRFLX);
    });

    it('should return RELAY for TURN connections', () => {
      expect(getConnectionType('relay', 'host')).toBe(ICEConnectionType.RELAY);
      expect(getConnectionType('host', 'relay')).toBe(ICEConnectionType.RELAY);
    });

    it('should return UNKNOWN for undefined types', () => {
      expect(getConnectionType(undefined, undefined)).toBe(ICEConnectionType.UNKNOWN);
      expect(getConnectionType('something', 'else')).toBe(ICEConnectionType.UNKNOWN);
    });
  });

  describe('calculateTransferProgress', () => {
    it('should calculate progress correctly', () => {
      const state: P2PTransferState = {
        direction: 'receiving',
        dataType: 'image',
        totalChunks: 10,
        chunksTransferred: 5,
        totalBytes: 1000,
        bytesTransferred: 500,
        startedAt: Date.now(),
        transferRate: 100,
      };

      expect(calculateTransferProgress(state)).toBe(50);
    });

    it('should return 0 for empty transfer', () => {
      const state: P2PTransferState = {
        direction: 'sending',
        dataType: 'prompt',
        totalChunks: 0,
        chunksTransferred: 0,
        totalBytes: 0,
        bytesTransferred: 0,
        startedAt: Date.now(),
        transferRate: 0,
      };

      expect(calculateTransferProgress(state)).toBe(0);
    });

    it('should return 100 when complete', () => {
      const state: P2PTransferState = {
        direction: 'receiving',
        dataType: 'image',
        totalChunks: 10,
        chunksTransferred: 10,
        totalBytes: 1000,
        bytesTransferred: 1000,
        startedAt: Date.now(),
        transferRate: 100,
      };

      expect(calculateTransferProgress(state)).toBe(100);
    });
  });

  describe('evaluateConnectionHealth', () => {
    it('should return good for healthy connection', () => {
      const stats: P2PConnectionStats = {
        state: P2PConnectionState.CONNECTED,
        connectionType: ICEConnectionType.HOST,
        rtt: 50,
        bytesSent: 1000,
        bytesReceived: 5000,
        packetsLost: 0,
        connectedAt: Date.now() - 60000,
      };

      const health = evaluateConnectionHealth(stats);
      expect(health.status).toBe('good');
    });

    it('should return degraded for high RTT', () => {
      const stats: P2PConnectionStats = {
        state: P2PConnectionState.CONNECTED,
        connectionType: ICEConnectionType.SRFLX,
        rtt: 600,
        bytesSent: 1000,
        bytesReceived: 5000,
        packetsLost: 0,
        connectedAt: Date.now() - 60000,
      };

      const health = evaluateConnectionHealth(stats);
      expect(health.status).toBe('degraded');
    });

    it('should return poor for very high RTT', () => {
      const stats: P2PConnectionStats = {
        state: P2PConnectionState.CONNECTED,
        connectionType: ICEConnectionType.RELAY,
        rtt: 1500,
        bytesSent: 1000,
        bytesReceived: 5000,
        packetsLost: 10,
        connectedAt: Date.now() - 60000,
      };

      const health = evaluateConnectionHealth(stats);
      expect(health.status).toBe('poor');
    });

    it('should degrade health for RELAY connections', () => {
      const stats: P2PConnectionStats = {
        state: P2PConnectionState.CONNECTED,
        connectionType: ICEConnectionType.RELAY,
        rtt: 100, // Low RTT but relay
        bytesSent: 1000,
        bytesReceived: 5000,
        packetsLost: 0,
        connectedAt: Date.now() - 60000,
      };

      const health = evaluateConnectionHealth(stats);
      expect(health.status).toBe('degraded');
    });

    it('should calculate uptime correctly', () => {
      const connectedAt = Date.now() - 120000; // 2 minutes ago
      const stats: P2PConnectionStats = {
        state: P2PConnectionState.CONNECTED,
        connectionType: ICEConnectionType.HOST,
        bytesSent: 1000,
        bytesReceived: 5000,
        packetsLost: 0,
        connectedAt,
      };

      const health = evaluateConnectionHealth(stats);
      expect(health.uptime).toBeGreaterThan(115);
      expect(health.uptime).toBeLessThan(125);
    });
  });

  describe('DEFAULT_P2P_CONFIG', () => {
    it('should have sensible defaults', () => {
      expect(DEFAULT_P2P_CONFIG.iceServers.length).toBeGreaterThan(0);
      expect(DEFAULT_P2P_CONFIG.iceGatheringTimeout).toBe(5000);
      expect(DEFAULT_P2P_CONFIG.connectionTimeout).toBe(15000);
      expect(DEFAULT_P2P_CONFIG.maxRetries).toBe(3);
      expect(DEFAULT_P2P_CONFIG.enableTurnFallback).toBe(true);
    });

    it('should include Google STUN servers', () => {
      const hasGoogleStun = DEFAULT_P2P_CONFIG.iceServers.some(
        (server) => typeof server.urls === 'string'
          ? server.urls.includes('google')
          : server.urls.some(url => url.includes('google'))
      );
      expect(hasGoogleStun).toBe(true);
    });
  });

  describe('P2PConnectionState', () => {
    it('should have all expected states', () => {
      expect(P2PConnectionState.DISCONNECTED).toBe('disconnected');
      expect(P2PConnectionState.CONNECTING).toBe('connecting');
      expect(P2PConnectionState.ICE_NEGOTIATING).toBe('ice_negotiating');
      expect(P2PConnectionState.CONNECTED).toBe('connected');
      expect(P2PConnectionState.FAILED).toBe('failed');
      expect(P2PConnectionState.CLOSED).toBe('closed');
    });
  });

  describe('ICEConnectionType', () => {
    it('should have all expected types', () => {
      expect(ICEConnectionType.HOST).toBe('host');
      expect(ICEConnectionType.SRFLX).toBe('srflx');
      expect(ICEConnectionType.PRFLX).toBe('prflx');
      expect(ICEConnectionType.RELAY).toBe('relay');
      expect(ICEConnectionType.UNKNOWN).toBe('unknown');
    });
  });
});
