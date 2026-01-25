import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { invoke, listen, isTauri } from '@/lib/tauri';
import { createLogger } from '@/lib/logger';

const logger = createLogger('BackgroundDownloadStore');

export interface BackgroundDownloadProgress {
  modelId: string;
  modelName: string;
  downloadedBytes: number;
  totalBytes: number;
  speedBps: number;
  progressPercent: number;
  status: 'downloading' | 'resuming' | 'verifying' | 'complete' | 'cancelled' | 'error';
  startedAt: number;
  error?: string;
}

export interface BackgroundDownloadState {
  // Active background downloads
  activeDownloads: Record<string, BackgroundDownloadProgress>;

  // Completed downloads during current session (for notifications)
  completedDownloads: string[];

  // Whether the user has been notified about completion
  notificationsSent: Record<string, boolean>;

  // Whether background download mode is enabled (user proceeded past model selection)
  isBackgroundMode: boolean;

  // Whether all downloads have completed and user can auto-transition to earning
  allDownloadsComplete: boolean;

  // Actions
  startBackgroundDownload: (modelId: string, modelName: string, totalBytes: number) => void;
  updateProgress: (progress: BackgroundDownloadProgress) => void;
  markComplete: (modelId: string) => void;
  markError: (modelId: string, error: string) => void;
  removeDownload: (modelId: string) => void;
  enableBackgroundMode: () => void;
  disableBackgroundMode: () => void;
  markNotificationSent: (modelId: string) => void;
  clearCompletedDownloads: () => void;
  reset: () => void;
}

// ============================================================================
// Selectors
// ============================================================================

/**
 * Get the total download progress across all active downloads
 */
export function getTotalProgress(state: BackgroundDownloadState): number {
  const downloads = Object.values(state.activeDownloads);
  if (downloads.length === 0) return 0;

  const totalBytes = downloads.reduce((sum, d) => sum + d.totalBytes, 0);
  const downloadedBytes = downloads.reduce((sum, d) => sum + d.downloadedBytes, 0);

  if (totalBytes === 0) return 0;
  return (downloadedBytes / totalBytes) * 100;
}

/**
 * Get count of active downloads
 */
export function getActiveDownloadCount(state: BackgroundDownloadState): number {
  return Object.values(state.activeDownloads).filter(
    (d) => d.status === 'downloading' || d.status === 'resuming' || d.status === 'verifying'
  ).length;
}

/**
 * Check if any downloads are in progress
 */
export function hasActiveDownloads(state: BackgroundDownloadState): boolean {
  return getActiveDownloadCount(state) > 0;
}

/**
 * Get downloads that completed but haven't been notified
 */
export function getUnnotifiedCompletions(state: BackgroundDownloadState): string[] {
  return state.completedDownloads.filter((id) => !state.notificationsSent[id]);
}

/**
 * Get the combined download speed across all active downloads
 */
export function getTotalSpeed(state: BackgroundDownloadState): number {
  return Object.values(state.activeDownloads)
    .filter((d) => d.status === 'downloading' || d.status === 'resuming')
    .reduce((sum, d) => sum + d.speedBps, 0);
}

/**
 * Get estimated time remaining for all downloads
 */
export function getEstimatedTimeRemaining(state: BackgroundDownloadState): number {
  const downloads = Object.values(state.activeDownloads).filter(
    (d) => d.status === 'downloading' || d.status === 'resuming'
  );

  if (downloads.length === 0) return 0;

  const totalRemaining = downloads.reduce((sum, d) => sum + (d.totalBytes - d.downloadedBytes), 0);
  const totalSpeed = getTotalSpeed(state);

  if (totalSpeed === 0) return Infinity;
  return totalRemaining / totalSpeed;
}

// ============================================================================
// Store
// ============================================================================

export const useBackgroundDownloadStore = create<BackgroundDownloadState>()(
  persist(
    (set) => ({
      activeDownloads: {},
      completedDownloads: [],
      notificationsSent: {},
      isBackgroundMode: false,
      allDownloadsComplete: false,

      startBackgroundDownload: (modelId, modelName, totalBytes) => {
        set((state) => ({
          activeDownloads: {
            ...state.activeDownloads,
            [modelId]: {
              modelId,
              modelName,
              downloadedBytes: 0,
              totalBytes,
              speedBps: 0,
              progressPercent: 0,
              status: 'downloading',
              startedAt: Date.now(),
            },
          },
        }));
      },

      updateProgress: (progress) => {
        set((state) => {
          const newActiveDownloads = {
            ...state.activeDownloads,
            [progress.modelId]: progress,
          };

          // Check if this download just completed
          const wasActive =
            state.activeDownloads[progress.modelId]?.status === 'downloading' ||
            state.activeDownloads[progress.modelId]?.status === 'resuming' ||
            state.activeDownloads[progress.modelId]?.status === 'verifying';
          const isNowComplete = progress.status === 'complete';

          let newCompletedDownloads = state.completedDownloads;
          if (wasActive && isNowComplete && !state.completedDownloads.includes(progress.modelId)) {
            newCompletedDownloads = [...state.completedDownloads, progress.modelId];
          }

          // Check if all downloads are now complete
          const allComplete = Object.values(newActiveDownloads).every(
            (d) => d.status === 'complete' || d.status === 'cancelled' || d.status === 'error'
          );

          return {
            activeDownloads: newActiveDownloads,
            completedDownloads: newCompletedDownloads,
            allDownloadsComplete: Object.keys(newActiveDownloads).length > 0 && allComplete,
          };
        });
      },

      markComplete: (modelId) => {
        set((state) => {
          const download = state.activeDownloads[modelId];
          if (!download) return state;

          const newActiveDownloads = {
            ...state.activeDownloads,
            [modelId]: {
              ...download,
              status: 'complete' as const,
              progressPercent: 100,
              downloadedBytes: download.totalBytes,
            },
          };

          const newCompletedDownloads = state.completedDownloads.includes(modelId)
            ? state.completedDownloads
            : [...state.completedDownloads, modelId];

          const allComplete = Object.values(newActiveDownloads).every(
            (d) => d.status === 'complete' || d.status === 'cancelled' || d.status === 'error'
          );

          return {
            activeDownloads: newActiveDownloads,
            completedDownloads: newCompletedDownloads,
            allDownloadsComplete: Object.keys(newActiveDownloads).length > 0 && allComplete,
          };
        });
      },

      markError: (modelId, error) => {
        set((state) => {
          const download = state.activeDownloads[modelId];
          if (!download) return state;

          return {
            activeDownloads: {
              ...state.activeDownloads,
              [modelId]: {
                ...download,
                status: 'error' as const,
                error,
              },
            },
          };
        });
      },

      removeDownload: (modelId) => {
        set((state) => {
          const { [modelId]: removed, ...remaining } = state.activeDownloads;
          return {
            activeDownloads: remaining,
            completedDownloads: state.completedDownloads.filter((id) => id !== modelId),
          };
        });
      },

      enableBackgroundMode: () => {
        set({ isBackgroundMode: true });
        logger.log('Background download mode enabled');
      },

      disableBackgroundMode: () => {
        set({ isBackgroundMode: false });
        logger.log('Background download mode disabled');
      },

      markNotificationSent: (modelId) => {
        set((state) => ({
          notificationsSent: {
            ...state.notificationsSent,
            [modelId]: true,
          },
        }));
      },

      clearCompletedDownloads: () => {
        set((state) => {
          const activeDownloads: Record<string, BackgroundDownloadProgress> = {};
          for (const [id, download] of Object.entries(state.activeDownloads)) {
            if (download.status !== 'complete') {
              activeDownloads[id] = download;
            }
          }
          return {
            activeDownloads,
            completedDownloads: [],
            notificationsSent: {},
          };
        });
      },

      reset: () => {
        set({
          activeDownloads: {},
          completedDownloads: [],
          notificationsSent: {},
          isBackgroundMode: false,
          allDownloadsComplete: false,
        });
      },
    }),
    {
      name: 'comqute-background-downloads',
      partialize: (state) => ({
        // Persist active downloads for resume after app restart
        activeDownloads: state.activeDownloads,
        isBackgroundMode: state.isBackgroundMode,
      }),
    }
  )
);

// ============================================================================
// Tauri Integration
// ============================================================================

/**
 * Send desktop notification via Tauri
 */
export async function sendDownloadCompleteNotification(modelName: string): Promise<void> {
  if (!isTauri()) {
    logger.log('[Mock] Desktop notification:', `${modelName} download complete`);
    return;
  }

  try {
    await invoke('send_notification', {
      title: 'Download Complete',
      body: `${modelName} has finished downloading. You can now start earning!`,
    });
    logger.log('Sent desktop notification for:', modelName);
  } catch (err) {
    logger.warn('Failed to send desktop notification:', err);
  }
}

/**
 * Update system tray tooltip with download progress
 */
export async function updateTrayDownloadProgress(
  totalProgress: number,
  downloadCount: number,
  speedBps: number
): Promise<void> {
  if (!isTauri()) {
    logger.log('[Mock] Tray update:', { totalProgress, downloadCount, speedBps });
    return;
  }

  try {
    await invoke('update_tray_download_progress', {
      progress: totalProgress,
      downloadCount,
      speedBps,
    });
  } catch (err) {
    logger.warn('Failed to update tray download progress:', err);
  }
}

/**
 * Clear system tray download progress indicator
 */
export async function clearTrayDownloadProgress(): Promise<void> {
  if (!isTauri()) {
    logger.log('[Mock] Clearing tray download progress');
    return;
  }

  try {
    await invoke('clear_tray_download_progress');
  } catch (err) {
    logger.warn('Failed to clear tray download progress:', err);
  }
}

/**
 * Setup event listeners for background download progress updates
 */
export function setupBackgroundDownloadListeners(): () => void {
  // Listen for download progress events
  const unlistenPromise = listen<{
    model_id: string;
    downloaded_bytes: number;
    total_bytes: number;
    speed_bps: number;
    progress_percent: number;
    status: 'downloading' | 'resuming' | 'verifying' | 'complete' | 'cancelled' | 'error';
  }>('model-download-progress', (event) => {
    const { payload } = event;
    const state = useBackgroundDownloadStore.getState();
    const existingDownload = state.activeDownloads[payload.model_id];

    if (existingDownload) {
      state.updateProgress({
        ...existingDownload,
        downloadedBytes: payload.downloaded_bytes,
        totalBytes: payload.total_bytes,
        speedBps: payload.speed_bps,
        progressPercent: payload.progress_percent,
        status: payload.status,
      });

      // Send notification if download completed and we're in background mode
      if (payload.status === 'complete' && state.isBackgroundMode) {
        sendDownloadCompleteNotification(existingDownload.modelName);
        state.markNotificationSent(payload.model_id);
      }

      // Update tray progress
      const newState = useBackgroundDownloadStore.getState();
      if (newState.isBackgroundMode) {
        const totalProgress = getTotalProgress(newState);
        const downloadCount = getActiveDownloadCount(newState);
        const totalSpeed = getTotalSpeed(newState);

        if (downloadCount > 0) {
          updateTrayDownloadProgress(totalProgress, downloadCount, totalSpeed);
        } else {
          clearTrayDownloadProgress();
        }
      }
    }
  });

  return () => {
    unlistenPromise.then((unlisten) => unlisten());
  };
}
