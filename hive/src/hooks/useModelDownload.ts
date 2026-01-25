import { useEffect, useState, useCallback, useRef } from 'react';
import { invoke, listen, isTauri, type PartialDownloadInfo } from '@/lib/tauri';
import { MODEL_CATALOG } from '@/lib/model-catalog';
import { createLogger } from '@/lib/logger';

const logger = createLogger('useModelDownload');

export interface ModelFileInfo {
  id: string;
  filename: string;
  path: string;
  size_bytes: number;
  exists: boolean;
}

export interface DownloadProgress {
  model_id: string;
  downloaded_bytes: number;
  total_bytes: number;
  speed_bps: number;
  progress_percent: number;
  status: 'downloading' | 'resuming' | 'verifying' | 'complete' | 'cancelled' | 'error';
}

export type ModelDownloadState = 'available' | 'downloading' | 'installed' | 'resumable';

export interface ModelState {
  downloadState: ModelDownloadState;
  progress?: DownloadProgress;
  filePath?: string;
  /** Info about resumable partial download, if any */
  partialDownload?: PartialDownloadInfo;
}

export interface UseModelDownloadOptions {
  onDownloadComplete?: (modelId: string) => void;
}

export interface UseModelDownloadReturn {
  modelStates: Record<string, ModelState>;
  isLoading: boolean;
  hasInstalledModel: boolean;
  isDownloading: boolean;
  hasResumableDownloads: boolean;
  modelsDirectory: string;
  downloadModel: (modelId: string) => Promise<void>;
  /** Cancel a download. If deletePartial is true, removes partial file (no resume). Default keeps partial for resume. */
  cancelDownload: (modelId: string, deletePartial?: boolean) => Promise<void>;
  removeModel: (modelId: string) => Promise<void>;
  /** Clean up partial downloads. If modelId provided, only that model. If maxAgeSeconds provided, only older than that. */
  cleanupPartialDownloads: (modelId?: string, maxAgeSeconds?: number) => Promise<number>;
  refreshModelStates: () => Promise<void>;
}

export function useModelDownload(options: UseModelDownloadOptions = {}): UseModelDownloadReturn {
  const { onDownloadComplete } = options;

  const [modelStates, setModelStates] = useState<Record<string, ModelState>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [modelsDirectory, setModelsDirectory] = useState<string>('');

  // Use ref to store the latest callback without causing effect re-runs
  const onDownloadCompleteRef = useRef(onDownloadComplete);
  onDownloadCompleteRef.current = onDownloadComplete;

  // Check which models are already installed and detect partial downloads
  const checkInstalledModels = useCallback(async () => {
    setIsLoading(true);
    try {
      // Get models directory path
      const modelsDir = await invoke<string>('get_models_dir');
      setModelsDirectory(modelsDir);

      // Check installed models
      const modelsToCheck = MODEL_CATALOG.map((m) => [m.id, m.filename] as [string, string]);
      const results = await invoke<ModelFileInfo[]>('check_models_exist', {
        models: modelsToCheck,
      });

      // Check for partial downloads
      const partialDownloads = await invoke<PartialDownloadInfo[]>('get_partial_downloads');
      const partialMap = new Map<string, PartialDownloadInfo>();
      for (const partial of partialDownloads) {
        partialMap.set(partial.model_id, partial);
      }

      const states: Record<string, ModelState> = {};
      for (const result of results) {
        const partial = partialMap.get(result.id);
        if (result.exists) {
          states[result.id] = {
            downloadState: 'installed',
            filePath: result.path,
          };
        } else if (partial && partial.is_resumable) {
          // Has a resumable partial download
          states[result.id] = {
            downloadState: 'resumable',
            partialDownload: partial,
          };
        } else {
          states[result.id] = { downloadState: 'available' };
        }
      }
      setModelStates(states);
    } catch (err) {
      logger.error('Failed to check installed models:', err);
      // Initialize all as available
      const states: Record<string, ModelState> = {};
      for (const model of MODEL_CATALOG) {
        states[model.id] = { downloadState: 'available' };
      }
      setModelStates(states);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Initial load
  useEffect(() => {
    checkInstalledModels();
  }, [checkInstalledModels]);

  // Listen for download progress events
  useEffect(() => {
    const handleProgress = (progress: DownloadProgress) => {
      setModelStates((prev) => {
        const newState = { ...prev };

        if (progress.status === 'complete') {
          newState[progress.model_id] = {
            downloadState: 'installed',
            progress: undefined,
          };
          // Notify via callback using ref to avoid stale closures
          onDownloadCompleteRef.current?.(progress.model_id);
        } else if (progress.status === 'cancelled' || progress.status === 'error') {
          newState[progress.model_id] = {
            downloadState: 'available',
            progress: undefined,
          };
        } else {
          newState[progress.model_id] = {
            downloadState: 'downloading',
            progress,
          };
        }

        return newState;
      });
    };

    // Listen to Tauri events
    const unlistenPromise = listen<DownloadProgress>('model-download-progress', (event) => {
      handleProgress(event.payload);
    });

    // Also listen to mock CustomEvents for browser development
    const handleMockEvent = (e: Event) => {
      const customEvent = e as CustomEvent<DownloadProgress>;
      handleProgress(customEvent.detail);
    };

    if (!isTauri()) {
      window.addEventListener('model-download-progress', handleMockEvent);
    }

    return () => {
      unlistenPromise.then((unlisten) => unlisten());
      if (!isTauri()) {
        window.removeEventListener('model-download-progress', handleMockEvent);
      }
    };
  }, []); // Empty deps - effect runs once, uses ref for callback

  const downloadModel = useCallback(async (modelId: string) => {
    const catalogModel = MODEL_CATALOG.find((m) => m.id === modelId);
    if (!catalogModel) {
      logger.error('Model not found in catalog:', modelId);
      return;
    }

    setModelStates((prev) => ({
      ...prev,
      [modelId]: { downloadState: 'downloading' },
    }));

    try {
      await invoke('download_model', {
        modelId: catalogModel.id,
        filename: catalogModel.filename,
        downloadUrl: catalogModel.downloadUrl,
        expectedSize: catalogModel.sizeBytes,
      });
    } catch (err) {
      logger.error('Download failed:', err);
      setModelStates((prev) => ({
        ...prev,
        [modelId]: { downloadState: 'available' },
      }));
    }
  }, []);

  const cancelDownload = useCallback(
    async (modelId: string, deletePartial = false) => {
      try {
        await invoke('cancel_model_download', { modelId, deletePartial });
        // After cancellation, refresh states to show resumable status
        // Small delay to let the backend process the cancellation
        setTimeout(() => {
          checkInstalledModels();
        }, 500);
      } catch (err) {
        logger.error('Cancel failed:', err);
      }
    },
    [checkInstalledModels]
  );

  const removeModel = useCallback(async (modelId: string) => {
    const catalogModel = MODEL_CATALOG.find((m) => m.id === modelId);
    if (!catalogModel) {
      logger.error('Model not found in catalog:', modelId);
      return;
    }

    try {
      await invoke('remove_model', {
        modelId: catalogModel.id,
        filename: catalogModel.filename,
      });
      setModelStates((prev) => ({
        ...prev,
        [modelId]: { downloadState: 'available', filePath: undefined, partialDownload: undefined },
      }));
    } catch (err) {
      logger.error('Remove failed:', err);
    }
  }, []);

  const cleanupPartialDownloads = useCallback(
    async (modelId?: string, maxAgeSeconds?: number): Promise<number> => {
      try {
        const count = await invoke<number>('cleanup_partial_downloads', {
          modelId,
          maxAgeSeconds,
        });
        // Refresh states after cleanup
        await checkInstalledModels();
        return count;
      } catch (err) {
        logger.error('Cleanup partial downloads failed:', err);
        return 0;
      }
    },
    [checkInstalledModels]
  );

  const hasInstalledModel = Object.values(modelStates).some((s) => s.downloadState === 'installed');
  const isDownloading = Object.values(modelStates).some((s) => s.downloadState === 'downloading');
  const hasResumableDownloads = Object.values(modelStates).some(
    (s) => s.downloadState === 'resumable'
  );

  return {
    modelStates,
    isLoading,
    hasInstalledModel,
    isDownloading,
    hasResumableDownloads,
    modelsDirectory,
    downloadModel,
    cancelDownload,
    removeModel,
    cleanupPartialDownloads,
    refreshModelStates: checkInstalledModels,
  };
}
