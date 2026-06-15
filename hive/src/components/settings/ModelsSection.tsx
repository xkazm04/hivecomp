import { useState, useCallback, useEffect } from 'react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ToastContainer } from '@/components/ui/Toast';
import { SkeletonModelsTable } from '@/components/ui/Skeleton';
import { useOnboardingStore } from '@/stores';
import {
  getRunnableModels,
  getRecommendedModel,
  estimateEarnings,
  formatEarnings,
  type ModelWithCompatibility,
} from '@/lib/gpu-compatibility';
import { useModelDownload } from '@/hooks/useModelDownload';
import type { SharedDepStatus } from '@/hooks/useModelDownload';
import { useToast, captureToastOrigin } from '@/hooks/useToast';
import type { ToastOrigin } from '@/components/ui/Toast';
import { ModelRow } from './models/ModelRow';
import { ModelTableHeader } from './models/ModelTableHeader';
import {
  EmptyModelsBanner,
  ResumableBanner,
  SdBinaryWarning,
  GpuInfoCard,
} from './models/InfoBanners';
import { useModelTesting } from './models/useModelTesting';
import { revealItemInDir } from '@tauri-apps/plugin-opener';

export function ModelsSection() {
  const detectedGpu = useOnboardingStore((s) => s.detectedGpu);
  const addDownloadedModel = useOnboardingStore((s) => s.addDownloadedModel);
  const vramMb = detectedGpu?.vramTotalMb ?? 8192;
  const compatibleModels = getRunnableModels(vramMb);

  // GPU-aware guidance: only surface when a real GPU is detected so we never
  // advise based on the fallback VRAM assumption.
  const recommendedModelId = detectedGpu ? (getRecommendedModel(vramMb)?.id ?? null) : null;
  const estimatedEarnings = detectedGpu ? formatEarnings(estimateEarnings(vramMb)) : null;

  const [expandedModel, setExpandedModel] = useState<string | null>(null);
  const [expandedBenchmarkDetails, setExpandedBenchmarkDetails] = useState<Set<string>>(new Set());
  const [modelToDelete, setModelToDelete] = useState<ModelWithCompatibility | null>(null);
  const [isConfirmDialogOpen, setIsConfirmDialogOpen] = useState(false);
  const [deleteButtonOrigin, setDeleteButtonOrigin] = useState<ToastOrigin | undefined>(undefined);
  const [pendingDeletion, setPendingDeletion] = useState<{
    model: ModelWithCompatibility;
    timeoutId: ReturnType<typeof setTimeout>;
  } | null>(null);
  const [checkingManualInstall, setCheckingManualInstall] = useState<string | null>(null);
  const [showSharedDeps, setShowSharedDeps] = useState(false);

  const { toasts, addToast, removeToast } = useToast();
  const {
    testingModel,
    generationState,
    testResults,
    benchmarks,
    sdBinaryInstalled,
    sdBinaryPath,
    handleTestGeneration,
    clearModelResults,
  } = useModelTesting();

  const handleDownloadComplete = useCallback(
    (modelId: string) => addDownloadedModel(modelId),
    [addDownloadedModel]
  );
  const {
    modelStates,
    isLoading,
    hasResumableDownloads,
    downloadModel,
    cancelDownload,
    removeModel,
    cleanupPartialDownloads,
    refreshModelStates,
    modelsDirectory,
    sharedDepsStatus,
    isDownloadingDeps,
    downloadMissingDeps,
  } = useModelDownload({ onDownloadComplete: handleDownloadComplete });

  const handleCleanupPartialDownload = useCallback(
    async (modelId: string) => {
      await cleanupPartialDownloads(modelId);
      addToast({ message: 'Partial download discarded', variant: 'info', duration: 3000 });
    },
    [cleanupPartialDownloads, addToast]
  );

  const handleCheckManualInstall = useCallback(
    async (modelId: string) => {
      setCheckingManualInstall(modelId);
      try {
        await refreshModelStates();
        const model = compatibleModels.find((m) => m.id === modelId);
        const state = modelStates[modelId];
        if (state?.downloadState === 'installed') {
          addToast({
            message: `${model?.name || 'Model'} found and ready to use!`,
            variant: 'success',
            duration: 3000,
          });
        } else {
          addToast({
            message: 'Model not found. Please check the file is in the correct location.',
            variant: 'error',
            duration: 5000,
          });
        }
      } finally {
        setCheckingManualInstall(null);
      }
    },
    [refreshModelStates, modelStates, compatibleModels, addToast]
  );

  const toggleBenchmarkDetails = useCallback((modelId: string) => {
    setExpandedBenchmarkDetails((prev) => {
      const next = new Set(prev);
      next.has(modelId) ? next.delete(modelId) : next.add(modelId);
      return next;
    });
  }, []);

  const handleTestWithExpand = useCallback(
    (model: ModelWithCompatibility, mode: 'quick' | 'hd') => {
      setExpandedModel(model.id);
      handleTestGeneration(model, mode);
    },
    [handleTestGeneration]
  );

  const handleRemoveModelClick = useCallback(
    (model: ModelWithCompatibility, event: React.MouseEvent<HTMLButtonElement>) => {
      setModelToDelete(model);
      setDeleteButtonOrigin(captureToastOrigin(event));
      setIsConfirmDialogOpen(true);
    },
    []
  );

  const handleConfirmRemove = useCallback(async () => {
    if (!modelToDelete) return;
    const model = modelToDelete;
    const origin = deleteButtonOrigin;
    setIsConfirmDialogOpen(false);
    setModelToDelete(null);
    setDeleteButtonOrigin(undefined);

    const timeoutId = setTimeout(async () => {
      await removeModel(model.id);
      clearModelResults(model.id);
      addToast({ message: `${model.name} has been removed`, variant: 'success', duration: 3000 });
      setPendingDeletion(null);
    }, 5000);

    setPendingDeletion({ model, timeoutId });
    addToast({
      message: `${model.name} will be removed`,
      variant: 'warning',
      duration: 5000,
      undoAction: () => {
        clearTimeout(timeoutId);
        setPendingDeletion(null);
        addToast({ message: 'Model removal cancelled', variant: 'success', duration: 3000 });
      },
      undoLabel: 'Undo',
      origin,
    });
  }, [modelToDelete, deleteButtonOrigin, removeModel, clearModelResults, addToast]);

  useEffect(
    () => () => {
      if (pendingDeletion) clearTimeout(pendingDeletion.timeoutId);
    },
    [pendingDeletion]
  );

  const installedCount = Object.values(modelStates).filter(
    (s) => s.downloadState === 'installed'
  ).length;

  const handleOpenFolder = useCallback(async () => {
    if (!modelsDirectory) return;
    try {
      await revealItemInDir(modelsDirectory);
    } catch (err) {
      console.error('Failed to open folder:', err);
      addToast({ message: 'Failed to open models folder', variant: 'error', duration: 3000 });
    }
  }, [modelsDirectory, addToast]);

  const installedDeps = sharedDepsStatus.filter((d) => d.exists).length;
  const totalDeps = sharedDepsStatus.length;
  const installedDepsSize = sharedDepsStatus
    .filter((d) => d.exists)
    .reduce((sum, d) => sum + d.sizeBytes, 0);
  const missingDeps = sharedDepsStatus.filter((d) => !d.exists);

  return (
    <div className="flex flex-col h-full">
      <div className="mb-4">
        <h2 className="text-xl font-semibold text-white mb-2">Model Management</h2>
        <p className="text-comqute-muted text-sm">
          Download, test, and manage AI models. {installedCount} of {compatibleModels.length}{' '}
          compatible models installed.
          {estimatedEarnings && (
            <>
              {' '}
              Est. earnings on your GPU:{' '}
              <span className="text-status-earning font-medium">{estimatedEarnings}/day</span>.
            </>
          )}
        </p>
      </div>

      {/* Models directory path + Open Folder */}
      {modelsDirectory && (
        <div className="mb-3 flex items-center gap-2 px-3 py-2 bg-comqute-surface/50 border border-comqute-border rounded-lg">
          <span className="text-comqute-muted text-xs shrink-0">Models folder:</span>
          <code className="text-xs text-comqute-text-secondary font-mono truncate flex-1">
            {modelsDirectory}
          </code>
          <button
            onClick={handleOpenFolder}
            className="shrink-0 px-2.5 py-1 text-xs font-medium text-comqute-text-secondary bg-comqute-surface border border-comqute-border rounded hover:bg-comqute-hover hover:text-white transition-colors"
          >
            Open Folder
          </button>
        </div>
      )}

      {/* Shared dependency status */}
      {totalDeps > 0 && (
        <div className="mb-3 border border-comqute-border rounded-lg overflow-hidden">
          <button
            onClick={() => setShowSharedDeps(!showSharedDeps)}
            className="w-full flex items-center justify-between px-3 py-2 bg-comqute-surface/30 hover:bg-comqute-surface/50 transition-colors text-left"
          >
            <div className="flex items-center gap-2">
              <span className="text-xs text-comqute-muted">Shared encoders:</span>
              <span className="text-xs font-medium text-white">
                {installedDeps}/{totalDeps} installed
              </span>
              {installedDepsSize > 0 && (
                <span className="text-xs text-comqute-muted">
                  ({(installedDepsSize / (1024 * 1024 * 1024)).toFixed(1)} GB)
                </span>
              )}
              {installedDeps === totalDeps && (
                <span className="text-xs text-status-success">All ready</span>
              )}
            </div>
            <span className="text-xs text-comqute-muted">{showSharedDeps ? '\u25B2' : '\u25BC'}</span>
          </button>
          {showSharedDeps && (
            <div className="px-3 py-2 space-y-1.5 bg-comqute-surface/20">
              {sharedDepsStatus.map((dep) => (
                <SharedDepRow key={dep.id} dep={dep} />
              ))}
              {missingDeps.length > 0 && (
                <div className="pt-1.5 border-t border-comqute-border/50">
                  <button
                    onClick={downloadMissingDeps}
                    disabled={isDownloadingDeps}
                    className="px-3 py-1.5 text-xs font-medium rounded bg-accent-primary/20 text-accent-primary hover:bg-accent-primary/30 disabled:opacity-50 transition-colors"
                  >
                    {isDownloadingDeps
                      ? 'Downloading...'
                      : `Download ${missingDeps.length} Missing File${missingDeps.length > 1 ? 's' : ''}`}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {installedCount === 0 && !isLoading && compatibleModels.length > 0 && (
        <EmptyModelsBanner
          firstModel={compatibleModels[0]}
          onDownloadFirst={() => downloadModel(compatibleModels[0].id)}
        />
      )}
      <ResumableBanner hasResumableDownloads={hasResumableDownloads} isLoading={isLoading} />
      <SdBinaryWarning sdBinaryInstalled={sdBinaryInstalled} sdBinaryPath={sdBinaryPath} />
      <GpuInfoCard detectedGpu={detectedGpu} compatibleModelCount={compatibleModels.length} />

      <div className="flex-1 min-h-0">
        <div className="border border-comqute-border rounded-lg overflow-hidden h-full flex flex-col">
          <ModelTableHeader />
          <div className="flex-1 overflow-y-auto custom-scrollbar">
            {isLoading ? (
              <SkeletonModelsTable rows={4} />
            ) : (
              compatibleModels.map((model) => (
                <ModelRow
                  key={model.id}
                  model={model}
                  state={modelStates[model.id] || { downloadState: 'available' }}
                  testResult={testResults[model.id]}
                  benchmark={benchmarks[model.id]}
                  isExpanded={expandedModel === model.id}
                  isTesting={testingModel === model.id}
                  isPendingDeletion={pendingDeletion?.model.id === model.id}
                  isCheckingManualInstall={checkingManualInstall === model.id}
                  isRecommended={recommendedModelId === model.id}
                  generationState={generationState}
                  expandedBenchmarkDetails={expandedBenchmarkDetails}
                  sdBinaryInstalled={sdBinaryInstalled}
                  modelsDirectory={modelsDirectory}
                  onDownload={() => downloadModel(model.id)}
                  onCancelDownload={cancelDownload}
                  onCleanupPartialDownload={handleCleanupPartialDownload}
                  onRemoveClick={handleRemoveModelClick}
                  onTestGeneration={handleTestWithExpand}
                  onToggleExpand={(id) => setExpandedModel(expandedModel === id ? null : id)}
                  onToggleBenchmarkDetails={toggleBenchmarkDetails}
                  onCheckManualInstall={handleCheckManualInstall}
                />
              ))
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        isOpen={isConfirmDialogOpen}
        title="Remove Model"
        message={
          modelToDelete && (
            <div className="space-y-2">
              <p>
                Are you sure you want to remove{' '}
                <strong className="text-white">{modelToDelete.name}</strong>?
              </p>
              <p className="text-status-error font-medium">
                This will delete {modelToDelete.sizeGb.toFixed(1)} GB from disk.
              </p>
              <p className="text-xs">You will need to re-download the model to use it again.</p>
            </div>
          )
        }
        confirmLabel="Remove"
        cancelLabel="Cancel"
        variant="danger"
        onConfirm={handleConfirmRemove}
        onCancel={() => {
          setModelToDelete(null);
          setDeleteButtonOrigin(undefined);
          setIsConfirmDialogOpen(false);
        }}
      />
      <ToastContainer toasts={toasts} onDismiss={removeToast} position="bottom-right" />
    </div>
  );
}

function SharedDepRow({ dep }: { dep: SharedDepStatus }) {
  const sizeMb = dep.sizeBytes / (1024 * 1024);
  const sizeLabel = sizeMb >= 1024 ? `${(sizeMb / 1024).toFixed(1)} GB` : `${sizeMb.toFixed(0)} MB`;

  return (
    <div className="flex items-center justify-between py-1">
      <div className="flex items-center gap-2">
        <span
          className={`w-1.5 h-1.5 rounded-full ${dep.exists ? 'bg-status-success' : 'bg-comqute-muted/40'}`}
        />
        <code className="text-xs font-mono text-comqute-text-secondary">{dep.filename}</code>
      </div>
      <div className="flex items-center gap-2">
        <span className="text-xs text-comqute-muted">{sizeLabel}</span>
        <span
          className={`text-xs px-1.5 py-0.5 rounded ${dep.exists ? 'bg-status-success/10 text-status-success' : 'bg-comqute-muted/10 text-comqute-muted'}`}
        >
          {dep.exists ? 'Installed' : 'Missing'}
        </span>
      </div>
    </div>
  );
}
