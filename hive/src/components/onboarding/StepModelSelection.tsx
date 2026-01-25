import { useCallback, useMemo } from 'react';
import { motion } from 'framer-motion';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { InlineDownloadProgress } from '@/components/ui/DownloadProgress';
import { useOnboardingStore, useBackgroundDownloadStore } from '@/stores';
import { getRunnableModels, type ModelWithCompatibility } from '@/lib/gpu-compatibility';
import { formatPrice, formatWeeklyGenerations, formatSize } from '@/lib/model-catalog';
import { useModelDownload } from '@/hooks/useModelDownload';

export function StepModelSelection() {
  const nextStep = useOnboardingStore((s) => s.nextStep);
  const prevStep = useOnboardingStore((s) => s.prevStep);
  const detectedGpu = useOnboardingStore((s) => s.detectedGpu);
  const addDownloadedModel = useOnboardingStore((s) => s.addDownloadedModel);

  // Background download store for enabling Dropbox-style background downloads
  const startBackgroundDownload = useBackgroundDownloadStore((s) => s.startBackgroundDownload);
  const enableBackgroundMode = useBackgroundDownloadStore((s) => s.enableBackgroundMode);

  const vramMb = detectedGpu?.vramTotalMb ?? 8192;
  const compatibleModels = getRunnableModels(vramMb);

  const handleDownloadComplete = useCallback(
    (modelId: string) => {
      addDownloadedModel(modelId);
    },
    [addDownloadedModel]
  );

  const {
    modelStates,
    isLoading,
    hasInstalledModel,
    isDownloading,
    hasResumableDownloads,
    downloadModel,
    cancelDownload,
    removeModel,
    cleanupPartialDownloads,
  } = useModelDownload({ onDownloadComplete: handleDownloadComplete });

  const handleCleanupPartialDownload = useCallback(
    async (modelId: string) => {
      await cleanupPartialDownloads(modelId);
    },
    [cleanupPartialDownloads]
  );

  const handleDownload = (model: ModelWithCompatibility) => {
    downloadModel(model.id);
    // Also register in background download store for tray progress
    startBackgroundDownload(model.id, model.name, model.sizeBytes || model.sizeGb * 1_000_000_000);
  };

  const handleCancelDownload = (modelId: string) => {
    cancelDownload(modelId);
  };

  const handleRemoveModel = (model: ModelWithCompatibility) => {
    removeModel(model.id);
  };

  // Handle continuing with background downloads
  const handleContinueWithBackgroundDownload = useCallback(() => {
    // Register all active downloads in the background store
    Object.entries(modelStates).forEach(([modelId, state]) => {
      if (state.downloadState === 'downloading' && state.progress) {
        const model = compatibleModels.find((m) => m.id === modelId);
        if (model) {
          startBackgroundDownload(
            modelId,
            model.name,
            state.progress.total_bytes || model.sizeBytes || model.sizeGb * 1_000_000_000
          );
        }
      }
    });
    enableBackgroundMode();
    nextStep();
  }, [modelStates, compatibleModels, startBackgroundDownload, enableBackgroundMode, nextStep]);

  // Determine if we can allow background download continuation
  const canContinueInBackground = useMemo(() => {
    // User can continue if:
    // 1. Has at least one model installed OR has a download in progress
    // 2. Has started at least one download
    const hasAnyDownloadActivity = Object.values(modelStates).some(
      (s) => s.downloadState === 'downloading' || s.downloadState === 'installed'
    );
    return hasAnyDownloadActivity;
  }, [modelStates]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="flex flex-col max-w-2xl mx-auto h-full"
    >
      <div className="text-center mb-4">
        <h2 className="text-2xl font-bold text-gradient mb-2">Choose Your Models</h2>
        <p className="text-comqute-muted">
          Download at least one model to start earning. You can add more later.
        </p>
      </div>

      {/* Resumable Downloads Banner */}
      {hasResumableDownloads && !isLoading && (
        <Card
          className="mb-4 p-3 border-comqute-cyan/50 bg-comqute-cyan/10"
          data-testid="resume-downloads-banner"
        >
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-lg bg-comqute-cyan/20 flex items-center justify-center flex-shrink-0">
              <svg viewBox="0 0 24 24" className="w-4 h-4 text-comqute-cyan">
                <path fill="currentColor" d="M8 5v14l11-7z" />
              </svg>
            </div>
            <div className="flex-1">
              <p className="text-sm font-medium text-comqute-cyan mb-1">
                Continue from where you left off
              </p>
              <p className="text-xs text-comqute-muted">
                Click "Resume" on any model below to continue your download without losing progress.
              </p>
            </div>
          </div>
        </Card>
      )}

      {/* GPU Info Reminder */}
      {detectedGpu && (
        <Card className="mb-4 p-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-comqute-fuchsia/10 flex items-center justify-center">
              <svg viewBox="0 0 24 24" className="w-5 h-5 text-comqute-fuchsia">
                <rect
                  x="4"
                  y="4"
                  width="16"
                  height="16"
                  rx="2"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                />
              </svg>
            </div>
            <div>
              <p className="text-sm font-medium text-white">{detectedGpu.name}</p>
              <p className="text-xs text-comqute-muted">
                {Math.round(detectedGpu.vramTotalMb / 1024)} GB VRAM • {compatibleModels.length}{' '}
                compatible models
              </p>
            </div>
          </div>
        </Card>
      )}

      {/* Model List with fixed height and scroll */}
      <div className="flex-1 min-h-0 mb-4">
        <div className="border border-comqute-border rounded-lg overflow-hidden h-full flex flex-col">
          {/* Table Header */}
          <div className="grid grid-cols-[1fr_80px_80px_100px_120px] gap-2 px-3 py-2 bg-comqute-surface/50 text-xs text-comqute-muted font-medium border-b border-comqute-border flex-shrink-0">
            <div>Model</div>
            <div className="text-right">Size</div>
            <div className="text-right">Price</div>
            <div className="text-right">Demand</div>
            <div className="text-center">Action</div>
          </div>

          {/* Scrollable Model Rows */}
          <div className="flex-1 overflow-y-auto max-h-[300px]">
            {isLoading ? (
              <div className="flex items-center justify-center py-8 text-comqute-muted">
                Loading models...
              </div>
            ) : (
              compatibleModels.map((model) => {
                const state = modelStates[model.id] || { downloadState: 'available' };

                return (
                  <div
                    key={model.id}
                    className="grid grid-cols-[1fr_80px_80px_100px_120px] gap-2 px-3 py-2.5 text-sm border-b border-comqute-border/50 last:border-b-0 hover:bg-comqute-surface/30"
                  >
                    <div className="flex flex-col justify-center">
                      <span className="text-white font-medium">{model.name}</span>
                      <span className="text-xs text-comqute-muted">{model.description}</span>
                    </div>
                    <div className="flex items-center justify-end text-comqute-muted">
                      {formatSize(model.sizeGb)}
                    </div>
                    <div className="flex items-center justify-end text-comqute-cyan">
                      {formatPrice(model.pricePerImage)}
                    </div>
                    <div className="flex items-center justify-end text-comqute-muted">
                      {formatWeeklyGenerations(model.weeklyGenerations)}/wk
                    </div>
                    <div className="flex items-center justify-center">
                      {state.downloadState === 'available' && (
                        <Button
                          size="sm"
                          onClick={() => handleDownload(model)}
                          className="text-xs px-3 py-1"
                          data-testid={`model-download-${model.id}-btn`}
                        >
                          Download
                        </Button>
                      )}

                      {state.downloadState === 'resumable' && state.partialDownload && (
                        <div className="w-full">
                          <div className="flex items-center justify-between text-xs mb-1">
                            <span className="text-comqute-muted">
                              {Math.round(state.partialDownload.progress_percent)}% saved
                            </span>
                            <button
                              onClick={() => handleCleanupPartialDownload(model.id)}
                              className="text-status-error hover:underline transition-colors duration-150"
                              data-testid={`model-discard-${model.id}-btn`}
                            >
                              Discard
                            </button>
                          </div>
                          <Button
                            size="sm"
                            onClick={() => handleDownload(model)}
                            className="text-xs px-3 py-1 w-full"
                            data-testid={`model-resume-${model.id}-btn`}
                          >
                            Resume
                          </Button>
                        </div>
                      )}

                      {state.downloadState === 'downloading' && state.progress && (
                        <div className="w-full">
                          <div className="flex items-center justify-end mb-1">
                            <button
                              onClick={() => handleCancelDownload(model.id)}
                              className="text-status-error hover:underline text-xs"
                              data-testid={`model-cancel-${model.id}-btn`}
                            >
                              Cancel
                            </button>
                          </div>
                          <InlineDownloadProgress
                            downloadedBytes={state.progress.downloaded_bytes}
                            totalBytes={state.progress.total_bytes}
                            speedBps={state.progress.speed_bps}
                            progressPercent={state.progress.progress_percent}
                            stage={state.progress.status}
                            showEta={true}
                          />
                        </div>
                      )}

                      {state.downloadState === 'downloading' && !state.progress && (
                        <span className="text-xs text-comqute-muted">Starting...</span>
                      )}

                      {state.downloadState === 'installed' && (
                        <div className="flex items-center gap-2">
                          <span className="text-status-earning text-xs font-medium">Installed</span>
                          <button
                            onClick={() => handleRemoveModel(model)}
                            className="text-xs text-comqute-muted hover:text-status-error"
                            title="Remove model"
                            data-testid={`model-remove-${model.id}-btn`}
                          >
                            ✕
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Status message */}
      <div className="mb-4 text-center">
        {!hasInstalledModel && !isDownloading && (
          <p className="text-sm text-status-paused">Download at least one model to continue</p>
        )}
        {isDownloading && !hasInstalledModel && (
          <div className="space-y-1">
            <p className="text-sm text-comqute-muted">Downloading...</p>
            <p className="text-xs text-comqute-cyan flex items-center justify-center gap-1.5">
              <svg viewBox="0 0 20 20" className="w-3.5 h-3.5 flex-shrink-0" fill="currentColor">
                <path
                  fillRule="evenodd"
                  d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"
                  clipRule="evenodd"
                />
              </svg>
              You can continue while this downloads in the background
            </p>
          </div>
        )}
        {isDownloading && hasInstalledModel && (
          <div className="space-y-1">
            <p className="text-sm text-status-earning">Ready to start earning!</p>
            <p className="text-xs text-comqute-muted">
              Additional downloads will continue in the background
            </p>
          </div>
        )}
        {hasInstalledModel && !isDownloading && (
          <p className="text-sm text-status-earning">Ready to start earning!</p>
        )}
      </div>

      {/* Background download info banner */}
      {isDownloading && (
        <Card
          className="mb-4 p-3 border-comqute-cyan/50 bg-comqute-cyan/10"
          data-testid="background-download-info"
        >
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-lg bg-comqute-cyan/20 flex items-center justify-center flex-shrink-0">
              <svg viewBox="0 0 24 24" className="w-4 h-4 text-comqute-cyan">
                <path fill="currentColor" d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z" />
              </svg>
            </div>
            <div className="flex-1">
              <p className="text-sm font-medium text-comqute-cyan mb-1">
                Continue while downloading
              </p>
              <p className="text-xs text-comqute-muted">
                Downloads will continue in the background. Progress is visible in your system tray.
                You'll get a notification when complete.
              </p>
            </div>
          </div>
        </Card>
      )}

      {/* Action buttons */}
      <div className="flex gap-3 flex-shrink-0">
        <Button variant="secondary" onClick={prevStep} className="flex-1" disabled={isDownloading}>
          Back
        </Button>
        {isDownloading && !hasInstalledModel ? (
          <Button
            size="lg"
            onClick={handleContinueWithBackgroundDownload}
            className="flex-[2] btn-fuchsia"
            data-testid="continue-background-download-btn"
          >
            <span className="flex items-center gap-2">
              <svg viewBox="0 0 20 20" className="w-4 h-4" fill="currentColor">
                <path
                  fillRule="evenodd"
                  d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-8.707l-3-3a1 1 0 00-1.414 1.414L10.586 9H7a1 1 0 100 2h3.586l-1.293 1.293a1 1 0 101.414 1.414l3-3a1 1 0 000-1.414z"
                  clipRule="evenodd"
                />
              </svg>
              Continue (Download in Background)
            </span>
          </Button>
        ) : (
          <Button
            size="lg"
            onClick={
              hasInstalledModel && isDownloading ? handleContinueWithBackgroundDownload : nextStep
            }
            disabled={!canContinueInBackground && !hasInstalledModel}
            className="flex-[2] btn-fuchsia"
            data-testid="continue-btn"
          >
            {hasInstalledModel ? 'Continue' : 'Download a Model First'}
          </Button>
        )}
      </div>
    </motion.div>
  );
}
