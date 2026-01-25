import { useCallback, useEffect, useState } from 'react';
import { invoke } from '@/lib/tauri';
import { createLogger } from '@/lib/logger';
import { Spinner } from '@/components/ui/Spinner';
import { cn } from '@/lib/cn';
import { useJobQueueStore } from '@/stores/job-queue-store';

const logger = createLogger('ConnectionPanel');

interface GpuInfo {
  id: string;
  name: string;
  vram_mb: number;
  is_compatible: boolean;
}

interface NetworkStatus {
  is_registered: boolean;
  connection_status: string;
  worker_id: string | null;
}

type ConnectionState = 'disconnected' | 'detecting' | 'registering' | 'connecting' | 'connected';

const DEFAULT_SUPPORTED_MODELS = ['flux-schnell', 'flux-dev', 'sdxl-turbo', 'sd-1.5'];

export function ConnectionPanel() {
  const [connectionState, setConnectionState] = useState<ConnectionState>('disconnected');
  const [gpus, setGpus] = useState<GpuInfo[]>([]);
  const [selectedGpu, setSelectedGpu] = useState<string | null>(null);
  const [workerId, setWorkerId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Get refresh function to update job queue after connection
  const refreshJobQueue = useJobQueueStore((s) => s.refreshAll);

  // Check initial status on mount
  useEffect(() => {
    const checkStatus = async () => {
      try {
        const status = await invoke<NetworkStatus>('get_network_status');
        logger.log('Initial network status:', status);

        if (status.connection_status === 'Connected') {
          setConnectionState('connected');
          setWorkerId(status.worker_id);
          // Refresh job queue with real data
          refreshJobQueue().catch((e) => logger.error('Failed to refresh job queue:', e));
        } else if (status.is_registered) {
          // Registered but not connected - try to connect
          setConnectionState('connecting');
          try {
            await invoke('connect_to_network');
            setConnectionState('connected');
            setWorkerId(status.worker_id);
            // Refresh job queue with real data
            await refreshJobQueue();
          } catch (err) {
            logger.error('Auto-connect failed:', err);
            setConnectionState('disconnected');
          }
        }

        // Also detect GPUs for the dropdown
        const detectedGpus = await invoke<GpuInfo[]>('detect_gpus');
        setGpus(detectedGpus);
        if (detectedGpus.length > 0) {
          setSelectedGpu(detectedGpus[0].id);
        }
      } catch (err) {
        logger.error('Failed to check initial status:', err);
      }
    };

    checkStatus();
  }, [refreshJobQueue]);

  const handleConnect = useCallback(async () => {
    if (!selectedGpu) {
      setError('Please select a GPU');
      return;
    }

    setError(null);

    try {
      // Step 1: Detect GPUs if not already done
      if (gpus.length === 0) {
        setConnectionState('detecting');
        const detectedGpus = await invoke<GpuInfo[]>('detect_gpus');
        setGpus(detectedGpus);
        if (detectedGpus.length === 0) {
          setError('No compatible GPUs detected');
          setConnectionState('disconnected');
          return;
        }
        setSelectedGpu(detectedGpus[0].id);
      }

      // Step 2: Register worker
      setConnectionState('registering');
      logger.log('Registering worker with GPU:', selectedGpu);

      const registeredWorkerId = await invoke<string>('register_worker', {
        gpuId: selectedGpu,
        supportedModels: DEFAULT_SUPPORTED_MODELS,
        region: null,
      });

      logger.log('Worker registered with ID:', registeredWorkerId);
      setWorkerId(registeredWorkerId);

      // Step 3: Connect to network
      setConnectionState('connecting');
      await invoke('connect_to_network');

      setConnectionState('connected');
      logger.log('Successfully connected to network');

      // Step 4: Refresh job queue to fetch real data from coordinator
      logger.log('Refreshing job queue with real data...');
      await refreshJobQueue();
      logger.log('Job queue refreshed');
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      logger.error('Connection failed:', err);
      setError(errorMsg);
      setConnectionState('disconnected');
    }
  }, [selectedGpu, gpus.length, refreshJobQueue]);

  const handleDisconnect = useCallback(async () => {
    try {
      await invoke('disconnect_from_network');
      setConnectionState('disconnected');
      logger.log('Disconnected from network');
    } catch (err) {
      logger.error('Disconnect failed:', err);
    }
  }, []);

  const isConnecting =
    connectionState === 'detecting' ||
    connectionState === 'registering' ||
    connectionState === 'connecting';

  const statusText = {
    disconnected: 'Disconnected',
    detecting: 'Detecting GPUs...',
    registering: 'Registering worker...',
    connecting: 'Connecting to network...',
    connected: 'Connected',
  };

  const statusColor = {
    disconnected: 'bg-gray-500',
    detecting: 'bg-yellow-500',
    registering: 'bg-yellow-500',
    connecting: 'bg-yellow-500',
    connected: 'bg-green-500',
  };

  return (
    <div className="bg-gray-900/50 border border-gray-700/50 rounded-lg p-4">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-semibold text-gray-200">Network Connection</h3>
        <div className="flex items-center gap-2">
          <div className={cn('w-2 h-2 rounded-full', statusColor[connectionState])} />
          <span className="text-xs text-gray-400">{statusText[connectionState]}</span>
        </div>
      </div>

      {error && (
        <div className="mb-4 p-2 bg-red-900/30 border border-red-700/50 rounded text-xs text-red-400">
          {error}
        </div>
      )}

      {connectionState === 'connected' ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-gray-400">Worker ID:</span>
            <span className="text-gray-200 font-mono">
              {workerId ? `${workerId.slice(0, 8)}...` : 'N/A'}
            </span>
          </div>

          <button
            onClick={handleDisconnect}
            className="w-full py-2 px-3 text-xs font-medium rounded bg-red-600/20 hover:bg-red-600/30 text-red-400 border border-red-700/50 transition-colors"
          >
            Disconnect
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {gpus.length > 0 && (
            <div>
              <label className="block text-xs text-gray-400 mb-1">Select GPU</label>
              <select
                value={selectedGpu || ''}
                onChange={(e) => setSelectedGpu(e.target.value)}
                disabled={isConnecting}
                className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1.5 text-xs text-gray-200 focus:outline-none focus:border-cyan-600"
              >
                {gpus.map((gpu) => (
                  <option key={gpu.id} value={gpu.id}>
                    {gpu.name} ({Math.round(gpu.vram_mb / 1024)}GB)
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            onClick={handleConnect}
            disabled={isConnecting}
            className={cn(
              'w-full py-2 px-3 text-xs font-medium rounded transition-colors flex items-center justify-center gap-2',
              isConnecting
                ? 'bg-gray-700 text-gray-400 cursor-not-allowed'
                : 'bg-cyan-600 hover:bg-cyan-500 text-white'
            )}
          >
            {isConnecting ? (
              <>
                <Spinner size="xs" />
                {statusText[connectionState]}
              </>
            ) : (
              'Register & Connect'
            )}
          </button>

          <p className="text-[10px] text-gray-500">
            Registers your GPU with the Hive network to receive jobs.
          </p>
        </div>
      )}
    </div>
  );
}
