import { useState, useCallback, useEffect } from 'react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ToastContainer } from '@/components/ui/Toast';
import { SkeletonModelsTable } from '@/components/ui/Skeleton';
import { useOnboardingStore } from '@/stores';
import { getRunnableModels, type ModelWithCompatibility } from '@/lib/gpu-compatibility';
import { useModelDownload } from '@/hooks/useModelDownload';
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

export function ModelsSection() {
  const detectedGpu = useOnboardingStore((s) => s.detectedGpu);
  const addDownloadedModel = useOnboardingStore((s) => s.addDownloadedModel);
  const vramMb = detectedGpu?.vramTotalMb ?? 8192;
  const compatibleModels = getRunnableModels(vramMb);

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

  return (
    <div className="flex flex-col h-full">
      <div className="mb-6">
        <h2 className="text-xl font-semibold text-white mb-2">Model Management</h2>
        <p className="text-comqute-muted text-sm">
          Download, test, and manage AI models. {installedCount} of {compatibleModels.length}{' '}
          compatible models installed.
        </p>
      </div>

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
