import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { act } from '@testing-library/react';
import { useConnectionStore } from './connection-store';
import type { WorkerRegistration, NetworkStatus } from '@/types/network';

// Mock the tauri invoke
vi.mock('@/lib/tauri', () => ({
  invoke: vi.fn(),
}));

// Mock the logger
vi.mock('@/lib/logger', () => ({
  createLogger: () => ({
    log: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  }),
}));

// Mock the event listener manager
vi.mock('@/lib/event-listener-manager', () => ({
  createEventListenerManager: () => ({
    setup: vi.fn(),
    cleanup: vi.fn(),
  }),
}));

describe('connection-store', () => {
  beforeEach(() => {
    // Reset store state before each test
    useConnectionStore.setState({
      connectionStatus: 'disconnected',
      errorMessage: null,
      workerId: null,
      isRegistered: false,
      lastHeartbeat: null,
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('initial state', () => {
    it('starts disconnected', () => {
      const { connectionStatus } = useConnectionStore.getState();
      expect(connectionStatus).toBe('disconnected');
    });

    it('has no error message initially', () => {
      const { errorMessage } = useConnectionStore.getState();
      expect(errorMessage).toBeNull();
    });

    it('has no worker ID initially', () => {
      const { workerId } = useConnectionStore.getState();
      expect(workerId).toBeNull();
    });

    it('is not registered initially', () => {
      const { isRegistered } = useConnectionStore.getState();
      expect(isRegistered).toBe(false);
    });

    it('has no heartbeat initially', () => {
      const { lastHeartbeat } = useConnectionStore.getState();
      expect(lastHeartbeat).toBeNull();
    });
  });

  describe('setConnectionStatus', () => {
    it('sets connection status', () => {
      act(() => {
        useConnectionStore.getState().setConnectionStatus('connected');
      });

      expect(useConnectionStore.getState().connectionStatus).toBe('connected');
    });

    it('sets connection status with error', () => {
      act(() => {
        useConnectionStore.getState().setConnectionStatus('error', 'Connection failed');
      });

      const { connectionStatus, errorMessage } = useConnectionStore.getState();
      expect(connectionStatus).toBe('error');
      expect(errorMessage).toBe('Connection failed');
    });

    it('clears error when no error provided', () => {
      act(() => {
        useConnectionStore.getState().setConnectionStatus('error', 'Some error');
        useConnectionStore.getState().setConnectionStatus('connected');
      });

      expect(useConnectionStore.getState().errorMessage).toBeNull();
    });

    it('handles all status transitions', () => {
      const statuses = [
        'disconnected',
        'connecting',
        'connected',
        'reconnecting',
        'error',
      ] as const;

      for (const status of statuses) {
        act(() => {
          useConnectionStore.getState().setConnectionStatus(status);
        });
        expect(useConnectionStore.getState().connectionStatus).toBe(status);
      }
    });
  });

  describe('setWorkerId', () => {
    it('sets worker ID', () => {
      act(() => {
        useConnectionStore.getState().setWorkerId('worker-123');
      });

      expect(useConnectionStore.getState().workerId).toBe('worker-123');
    });

    it('clears worker ID', () => {
      act(() => {
        useConnectionStore.getState().setWorkerId('worker-123');
        useConnectionStore.getState().setWorkerId(null);
      });

      expect(useConnectionStore.getState().workerId).toBeNull();
    });
  });

  describe('setIsRegistered', () => {
    it('sets registered state', () => {
      act(() => {
        useConnectionStore.getState().setIsRegistered(true);
      });

      expect(useConnectionStore.getState().isRegistered).toBe(true);
    });

    it('unsets registered state', () => {
      act(() => {
        useConnectionStore.getState().setIsRegistered(true);
        useConnectionStore.getState().setIsRegistered(false);
      });

      expect(useConnectionStore.getState().isRegistered).toBe(false);
    });
  });

  describe('setLastHeartbeat', () => {
    it('sets last heartbeat timestamp', () => {
      const timestamp = Date.now();

      act(() => {
        useConnectionStore.getState().setLastHeartbeat(timestamp);
      });

      expect(useConnectionStore.getState().lastHeartbeat).toBe(timestamp);
    });
  });

  describe('register', () => {
    const mockRegistration: WorkerRegistration = {
      gpuModel: 'RTX 4090',
      vramMb: 24576,
      supportedModels: ['sdxl-turbo', 'flux-schnell'],
      maxConcurrentJobs: 1,
    };

    it('sets connecting status before registration', async () => {
      const { invoke } = await import('@/lib/tauri');
      vi.mocked(invoke).mockImplementation(async () => {
        // Check state during invocation
        expect(useConnectionStore.getState().connectionStatus).toBe('connecting');
      });

      await useConnectionStore.getState().register(mockRegistration);
    });

    it('calls invoke with correct parameters', async () => {
      const { invoke } = await import('@/lib/tauri');
      vi.mocked(invoke).mockResolvedValue(undefined);

      await useConnectionStore.getState().register(mockRegistration);

      expect(invoke).toHaveBeenCalledWith('register_worker', {
        gpuModel: 'RTX 4090',
        vramMb: 24576,
        supportedModels: ['sdxl-turbo', 'flux-schnell'],
        maxConcurrentJobs: 1,
      });
    });

    it('sets isRegistered on success', async () => {
      const { invoke } = await import('@/lib/tauri');
      vi.mocked(invoke).mockResolvedValue(undefined);

      await useConnectionStore.getState().register(mockRegistration);

      expect(useConnectionStore.getState().isRegistered).toBe(true);
    });

    it('sets error state on failure', async () => {
      const { invoke } = await import('@/lib/tauri');
      vi.mocked(invoke).mockRejectedValue(new Error('Registration failed'));

      await expect(useConnectionStore.getState().register(mockRegistration)).rejects.toThrow(
        'Registration failed'
      );

      const { connectionStatus, errorMessage, isRegistered } = useConnectionStore.getState();
      expect(connectionStatus).toBe('error');
      expect(errorMessage).toBe('Error: Registration failed');
      expect(isRegistered).toBe(false);
    });
  });

  describe('connect', () => {
    it('sets connecting status before connection', async () => {
      const { invoke } = await import('@/lib/tauri');
      vi.mocked(invoke).mockImplementation(async () => {
        expect(useConnectionStore.getState().connectionStatus).toBe('connecting');
      });

      await useConnectionStore.getState().connect();
    });

    it('calls invoke with correct command', async () => {
      const { invoke } = await import('@/lib/tauri');
      vi.mocked(invoke).mockResolvedValue(undefined);

      await useConnectionStore.getState().connect();

      expect(invoke).toHaveBeenCalledWith('connect_to_network');
    });

    it('sets connected status on success', async () => {
      const { invoke } = await import('@/lib/tauri');
      vi.mocked(invoke).mockResolvedValue(undefined);

      await useConnectionStore.getState().connect();

      expect(useConnectionStore.getState().connectionStatus).toBe('connected');
    });

    it('sets error state on failure', async () => {
      const { invoke } = await import('@/lib/tauri');
      vi.mocked(invoke).mockRejectedValue(new Error('Connection failed'));

      await expect(useConnectionStore.getState().connect()).rejects.toThrow('Connection failed');

      const { connectionStatus, errorMessage } = useConnectionStore.getState();
      expect(connectionStatus).toBe('error');
      expect(errorMessage).toBe('Error: Connection failed');
    });
  });

  describe('disconnect', () => {
    it('calls invoke with correct command', async () => {
      const { invoke } = await import('@/lib/tauri');
      vi.mocked(invoke).mockResolvedValue(undefined);

      useConnectionStore.setState({ connectionStatus: 'connected' });

      await useConnectionStore.getState().disconnect();

      expect(invoke).toHaveBeenCalledWith('disconnect_from_network');
    });

    it('sets disconnected status on success', async () => {
      const { invoke } = await import('@/lib/tauri');
      vi.mocked(invoke).mockResolvedValue(undefined);

      useConnectionStore.setState({ connectionStatus: 'connected' });

      await useConnectionStore.getState().disconnect();

      const { connectionStatus, errorMessage } = useConnectionStore.getState();
      expect(connectionStatus).toBe('disconnected');
      expect(errorMessage).toBeNull();
    });

    it('throws error on failure', async () => {
      const { invoke } = await import('@/lib/tauri');
      vi.mocked(invoke).mockRejectedValue(new Error('Disconnect failed'));

      await expect(useConnectionStore.getState().disconnect()).rejects.toThrow('Disconnect failed');
    });
  });

  describe('checkRegistration', () => {
    it('calls invoke and updates isRegistered', async () => {
      const { invoke } = await import('@/lib/tauri');
      vi.mocked(invoke).mockResolvedValue(true);

      const result = await useConnectionStore.getState().checkRegistration();

      expect(invoke).toHaveBeenCalledWith('is_worker_registered');
      expect(result).toBe(true);
      expect(useConnectionStore.getState().isRegistered).toBe(true);
    });

    it('returns false and updates state when not registered', async () => {
      const { invoke } = await import('@/lib/tauri');
      vi.mocked(invoke).mockResolvedValue(false);

      const result = await useConnectionStore.getState().checkRegistration();

      expect(result).toBe(false);
      expect(useConnectionStore.getState().isRegistered).toBe(false);
    });

    it('returns false on error', async () => {
      const { invoke } = await import('@/lib/tauri');
      vi.mocked(invoke).mockRejectedValue(new Error('Check failed'));

      const result = await useConnectionStore.getState().checkRegistration();

      expect(result).toBe(false);
    });
  });

  describe('fetchNetworkStatus', () => {
    const mockStatus: NetworkStatus = {
      connectionStatus: 'connected',
      errorMessage: null,
      workerId: 'worker-456',
      lastHeartbeat: 1234567890,
    };

    it('calls invoke and updates state', async () => {
      const { invoke } = await import('@/lib/tauri');
      vi.mocked(invoke).mockResolvedValue(mockStatus);

      const result = await useConnectionStore.getState().fetchNetworkStatus();

      expect(invoke).toHaveBeenCalledWith('get_network_status');
      expect(result).toEqual(mockStatus);

      const state = useConnectionStore.getState();
      expect(state.connectionStatus).toBe('connected');
      expect(state.errorMessage).toBeNull();
      expect(state.workerId).toBe('worker-456');
      expect(state.lastHeartbeat).toBe(1234567890);
    });

    it('throws error on failure', async () => {
      const { invoke } = await import('@/lib/tauri');
      vi.mocked(invoke).mockRejectedValue(new Error('Fetch failed'));

      await expect(useConnectionStore.getState().fetchNetworkStatus()).rejects.toThrow(
        'Fetch failed'
      );
    });
  });
});
