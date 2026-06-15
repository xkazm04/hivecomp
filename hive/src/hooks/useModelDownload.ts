import { useEffect, useState, useCallback, useRef } from 'react';
import { invoke, listen, isTauri, type PartialDownloadInfo } from '@/lib/tauri';
import { MODEL_CATALOG } from '@/lib/model-catalog';
import { createLogger } from '@/lib/logger';

const logger = createLogger('useModelDownload');

// Shared dependency definitions (matches model-catalog.ts constants)
const SHARED_DEPS = [
  { id: 'clip_l', filename: 'clip_l.safetensors', subdirectory: 'shared', sizeBytes: 246_144_000 },
  {
    id: 'clip_g',
    filename: 'clip_g.safetensors',
    subdirectory: 'shared',
    sizeBytes: 1_395_864_064,
  },
  {
    id: 't5xxl',
    filename: 't5xxl_fp8_e4m3fn.safetensors',
    subdirectory: 'shared',
    sizeBytes: 5_251_891_200,
  },
  { id: 'ae_vae', filename: 'ae.sft', subdirectory: 'shared', sizeBytes: 335_304_704 },
] as const;

export interface SharedDepStatus {
  id: string;
  filename: string;
  sizeBytes: number;
  exists: boolean;
}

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
  sharedDepsStatus: SharedDepStatus[];
  isDownloadingDeps: boolean;
  downloadModel: (modelId: string) => Promise<void>;
  /** Cancel a download. If deletePartial is true, removes partial file (no resume). Default keeps partial for resume. */
  cancelDownload: (modelId: string, deletePartial?: boolean) => Promise<void>;
  removeModel: (modelId: string) => Promise<void>;
  /** Download all missing shared dependency files. */
  downloadMissingDeps: () => Promise<void>;
  /** Clean up partial downloads. If modelId provided, only that model. If maxAgeSeconds provided, only older than that. */
  cleanupPartialDownloads: (modelId?: string, maxAgeSeconds?: number) => Promise<number>;
  refreshModelStates: () => Promise<void>;
}

export function useModelDownload(options: UseModelDownloadOptions = {}): UseModelDownloadReturn {
  const { onDownloadComplete } = options;

  const [modelStates, setModelStates] = useState<Record<string, ModelState>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [modelsDirectory, setModelsDirectory] = useState<string>('');
  const [sharedDepsStatus, setSharedDepsStatus] = useState<SharedDepStatus[]>([]);
  const [isDownloadingDeps, setIsDownloadingDeps] = useState(false);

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

      // Check shared dependency status
      const depsStatus: SharedDepStatus[] = [];
      for (const dep of SHARED_DEPS) {
        try {
          const depInfo = await invoke<ModelFileInfo>('check_dependency_exists', {
            filename: dep.filename,
            subdirectory: dep.subdirectory,
          });
          depsStatus.push({
            id: dep.id,
            filename: dep.filename,
            sizeBytes: dep.sizeBytes,
            exists: depInfo.exists,
          });
        } catch {
          depsStatus.push({
            id: dep.id,
            filename: dep.filename,
            sizeBytes: dep.sizeBytes,
            exists: false,
          });
        }
      }
      setSharedDepsStatus(depsStatus);
    } catch (err) {
      logger.error('Failed to check installed models:', err);
      // Initialize all as available
      const states: Record<string, ModelState> = {};
      for (const model of MODEL_CATALOG) {
        states[model.id] = { downloadState: 'available' };
      }
      setModelStates(states);
      setSharedDepsStatus(
        SHARED_DEPS.map((d) => ({ id: d.id, filename: d.filename, sizeBytes: d.sizeBytes, exists: false }))
      );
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
      // Download dependencies first (shared text encoders, VAE)
      if (catalogModel.dependencies && catalogModel.dependencies.length > 0) {
        for (const dep of catalogModel.dependencies) {
          // Check if dependency already exists
          const depInfo = await invoke<ModelFileInfo>('check_dependency_exists', {
            filename: dep.filename,
            subdirectory: dep.subdirectory,
          });

          if (!depInfo.exists) {
            logger.info(`Downloading dependency: ${dep.filename} for ${modelId}`);
            await invoke('download_model', {
              modelId: `dep-${dep.id}`,
              filename: dep.filename,
              downloadUrl: dep.downloadUrl,
              expectedSize: dep.sizeBytes,
              subdirectory: dep.subdirectory,
            });
          } else {
            logger.info(`Dependency already exists: ${dep.filename}`);
          }
        }
      }

      // Download the main model file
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

  const downloadMissingDeps = useCallback(async () => {
    const missing = sharedDepsStatus.filter((d) => !d.exists);
    if (missing.length === 0) return;

    setIsDownloadingDeps(true);
    try {
      // Find the full dep info from SHARED_DEPS (need downloadUrl)
      const catalogDeps = MODEL_CATALOG.flatMap((m) => m.dependencies ?? []);
      for (const dep of missing) {
        const catalogDep = catalogDeps.find((d) => d.id === dep.id);
        if (!catalogDep) continue;

        logger.info(`Downloading missing shared dep: ${dep.filename}`);
        await invoke('download_model', {
          modelId: `dep-${dep.id}`,
          filename: catalogDep.filename,
          downloadUrl: catalogDep.downloadUrl,
          expectedSize: catalogDep.sizeBytes,
          subdirectory: catalogDep.subdirectory,
        });
      }
      // Refresh to update status
      await checkInstalledModels();
    } catch (err) {
      logger.error('Failed to download missing deps:', err);
    } finally {
      setIsDownloadingDeps(false);
    }
  }, [sharedDepsStatus, checkInstalledModels]);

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
    sharedDepsStatus,
    isDownloadingDeps,
    downloadModel,
    cancelDownload,
    removeModel,
    downloadMissingDeps,
    cleanupPartialDownloads,
    refreshModelStates: checkInstalledModels,
  };
}
