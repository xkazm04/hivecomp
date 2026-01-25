import { create } from 'zustand';
import { invoke } from '@/lib/tauri';
import type { NetworkStatus, WorkerRegistration } from '@/types/network';
import { createLogger } from '@/lib/logger';
import { createEventListenerManager } from '@/lib/event-listener-manager';

const logger = createLogger('ConnectionStore');
const eventManager = createEventListenerManager('ConnectionStore');

type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error';

interface ConnectionState {
  // Connection state
  connectionStatus: ConnectionStatus;
  errorMessage: string | null;
  workerId: string | null;
  isRegistered: boolean;
  lastHeartbeat: number | null;

  // Actions
  setConnectionStatus: (status: ConnectionStatus, error?: string) => void;
  setWorkerId: (id: string | null) => void;
  setIsRegistered: (registered: boolean) => void;
  setLastHeartbeat: (timestamp: number) => void;

  // Tauri commands
  register: (registration: WorkerRegistration) => Promise<void>;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  checkRegistration: () => Promise<boolean>;
  fetchNetworkStatus: () => Promise<NetworkStatus>;
}

export const useConnectionStore = create<ConnectionState>()((set) => ({
  // Initial state
  connectionStatus: 'disconnected',
  errorMessage: null,
  workerId: null,
  isRegistered: false,
  lastHeartbeat: null,

  // State setters
  setConnectionStatus: (status, error) =>
    set({
      connectionStatus: status,
      errorMessage: error || null,
    }),

  setWorkerId: (id) => set({ workerId: id }),

  setIsRegistered: (registered) => set({ isRegistered: registered }),

  setLastHeartbeat: (timestamp) => set({ lastHeartbeat: timestamp }),

  // Tauri command wrappers
  register: async (registration) => {
    set({ connectionStatus: 'connecting', errorMessage: null });
    try {
      await invoke('register_worker', {
        gpuModel: registration.gpuModel,
        vramMb: registration.vramMb,
        supportedModels: registration.supportedModels,
        maxConcurrentJobs: registration.maxConcurrentJobs,
      });
      set({ isRegistered: true });
    } catch (error) {
      set({
        connectionStatus: 'error',
        errorMessage: String(error),
        isRegistered: false,
      });
      throw error;
    }
  },

  connect: async () => {
    set({ connectionStatus: 'connecting', errorMessage: null });
    try {
      await invoke('connect_to_network');
      set({ connectionStatus: 'connected' });
    } catch (error) {
      set({
        connectionStatus: 'error',
        errorMessage: String(error),
      });
      throw error;
    }
  },

  disconnect: async () => {
    try {
      await invoke('disconnect_from_network');
      set({
        connectionStatus: 'disconnected',
        errorMessage: null,
      });
    } catch (error) {
      logger.error('Failed to disconnect:', error);
      throw error;
    }
  },

  checkRegistration: async () => {
    try {
      const registered = await invoke<boolean>('is_worker_registered');
      set({ isRegistered: registered });
      return registered;
    } catch (error) {
      logger.error('Failed to check registration:', error);
      return false;
    }
  },

  fetchNetworkStatus: async () => {
    try {
      const status = await invoke<NetworkStatus>('get_network_status');
      set({
        connectionStatus: status.connectionStatus,
        errorMessage: status.errorMessage,
        workerId: status.workerId,
        lastHeartbeat: status.lastHeartbeat,
      });
      return status;
    } catch (error) {
      logger.error('Failed to fetch network status:', error);
      throw error;
    }
  },
}));

// Event listener setup for connection-related Tauri events
export async function setupConnectionEventListeners(): Promise<void> {
  const store = useConnectionStore.getState();

  await eventManager.setup([
    {
      eventName: 'connection_status',
      handler: (event: { payload: { status: ConnectionStatus; error?: string } }) => {
        logger.log('Connection status changed:', event.payload);
        store.setConnectionStatus(event.payload.status, event.payload.error);
      },
    },
    {
      eventName: 'heartbeat_ack',
      handler: (event: { payload: { timestamp: number } }) => {
        store.setLastHeartbeat(event.payload.timestamp);
      },
    },
  ]);
}

export async function cleanupConnectionEventListeners(): Promise<void> {
  await eventManager.cleanup();
}
