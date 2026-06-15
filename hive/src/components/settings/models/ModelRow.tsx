import { motion, AnimatePresence } from 'framer-motion';
import { Button } from '@/components/ui/Button';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { formatPrice, formatWeeklyGenerations, formatSize } from '@/lib/model-catalog';
import type { ModelRowProps, TestMode } from './types';
import { TestResultPanel } from './TestResultPanel';
import { ManualDownloadGuide } from './ManualDownloadGuide';

export function ModelRow({
  model,
  state,
  testResult,
  benchmark,
  isExpanded,
  isTesting,
  isPendingDeletion,
  isCheckingManualInstall,
  isRecommended,
  generationState,
  expandedBenchmarkDetails,
  sdBinaryInstalled,
  modelsDirectory,
  onDownload,
  onCancelDownload,
  onCleanupPartialDownload,
  onRemoveClick,
  onTestGeneration,
  onToggleExpand,
  onToggleBenchmarkDetails,
  onCheckManualInstall,
}: ModelRowProps & { isRecommended?: boolean }) {
  return (
    <div className="border-b border-comqute-border/50 last:border-b-0">
      {/* Main Row */}
      <div
        className="grid grid-cols-[1fr_70px_70px_90px_180px] gap-2 px-3 py-2.5 text-sm cursor-pointer transition-all duration-150 ease-[cubic-bezier(0.4,0,0.2,1)] hover:bg-comqute-surface/30 active:scale-[0.995] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-comqute-cyan"
        onClick={() => onToggleExpand(model.id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onToggleExpand(model.id);
          }
        }}
        tabIndex={0}
        role="button"
        aria-expanded={isExpanded}
        aria-label={`${model.name} model - ${state.downloadState}`}
        data-testid={`model-row-${model.id}`}
      >
        <div className="flex flex-col justify-center">
          <div className="flex items-center gap-2">
            <span className="text-white font-medium">{model.name}</span>
            {isRecommended && (
              <span
                className="text-xs px-1.5 py-0.5 rounded bg-status-earning/20 text-status-earning whitespace-nowrap"
                title="Best price/demand match for your detected GPU"
              >
                ★ Recommended
              </span>
            )}
            {state.downloadState === 'installed' && benchmark && (
              <span
                className={`text-xs px-1.5 py-0.5 rounded ${
                  benchmark.percentile >= 75
                    ? 'bg-status-earning/20 text-status-earning'
                    : benchmark.percentile >= 50
                      ? 'bg-comqute-cyan/20 text-comqute-cyan'
                      : 'bg-status-paused/20 text-status-paused'
                }`}
              >
                {benchmark.percentile}th %ile
              </span>
            )}
          </div>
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
        <div
          className="flex items-center justify-center gap-2"
          onClick={(e) => e.stopPropagation()}
        >
          <ActionButtons
            model={model}
            state={state}
            isTesting={isTesting}
            isPendingDeletion={isPendingDeletion}
            isCheckingManualInstall={isCheckingManualInstall}
            modelsDirectory={modelsDirectory}
            onDownload={onDownload}
            onCancelDownload={onCancelDownload}
            onCleanupPartialDownload={onCleanupPartialDownload}
            onRemoveClick={onRemoveClick}
            onTestGeneration={onTestGeneration}
            onCheckManualInstall={onCheckManualInstall}
          />
        </div>
      </div>

      {/* Expanded Details */}
      <AnimatePresence>
        {isExpanded && state.downloadState === 'installed' && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="px-3 py-4 bg-comqute-surface/20 border-t border-comqute-border/30">
              <TestResultPanel
                model={model}
                isTesting={isTesting}
                generationState={generationState}
                testResult={testResult}
                benchmark={benchmark}
                expandedBenchmarkDetails={expandedBenchmarkDetails}
                sdBinaryInstalled={sdBinaryInstalled}
                onTestGeneration={onTestGeneration}
                onToggleBenchmarkDetails={onToggleBenchmarkDetails}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

interface ActionButtonsProps {
  model: ModelRowProps['model'];
  state: ModelRowProps['state'];
  isTesting: boolean;
  isPendingDeletion: boolean;
  isCheckingManualInstall?: boolean;
  modelsDirectory: string;
  onDownload: ModelRowProps['onDownload'];
  onCancelDownload: ModelRowProps['onCancelDownload'];
  onCleanupPartialDownload: ModelRowProps['onCleanupPartialDownload'];
  onRemoveClick: ModelRowProps['onRemoveClick'];
  onTestGeneration: ModelRowProps['onTestGeneration'];
  onCheckManualInstall: ModelRowProps['onCheckManualInstall'];
}

function ActionButtons({
  model,
  state,
  isTesting,
  isPendingDeletion,
  isCheckingManualInstall,
  modelsDirectory,
  onDownload,
  onCancelDownload,
  onCleanupPartialDownload,
  onRemoveClick,
  onTestGeneration,
  onCheckManualInstall,
}: ActionButtonsProps) {
  // Show manual download guide for gated models
  if (state.downloadState === 'available' && model.requiresManualDownload) {
    return (
      <ManualDownloadGuide
        model={model}
        modelsDirectory={modelsDirectory}
        onCheckInstalled={() => onCheckManualInstall(model.id)}
        isChecking={isCheckingManualInstall}
      />
    );
  }

  if (state.downloadState === 'available') {
    return (
      <Button
        size="sm"
        onClick={onDownload}
        className="text-xs px-3 py-1"
        data-testid={`model-download-${model.id}-btn`}
      >
        Download
      </Button>
    );
  }

  if (state.downloadState === 'resumable' && state.partialDownload) {
    return (
      <div className="w-full">
        <div className="flex items-center justify-between text-xs mb-1">
          <span className="text-comqute-muted">
            {Math.round(state.partialDownload.progress_percent)}% saved
          </span>
          <button
            onClick={() => onCleanupPartialDownload(model.id)}
            className="text-status-error hover:underline transition-colors duration-150"
            data-testid={`model-discard-${model.id}-btn`}
          >
            Discard
          </button>
        </div>
        <Button
          size="sm"
          onClick={onDownload}
          className="text-xs px-3 py-1 w-full"
          data-testid={`model-resume-${model.id}-btn`}
        >
          Resume Download
        </Button>
      </div>
    );
  }

  if (state.downloadState === 'downloading' && state.progress) {
    return (
      <div className="w-full">
        <div className="flex items-center justify-between text-xs mb-1">
          <span className="text-comqute-muted">{Math.round(state.progress.progress_percent)}%</span>
          <button
            onClick={() => onCancelDownload(model.id)}
            className="text-status-error hover:underline transition-colors duration-150"
            data-testid={`model-cancel-${model.id}-btn`}
          >
            Cancel
          </button>
        </div>
        <ProgressBar value={state.progress.progress_percent} size="sm" animated />
      </div>
    );
  }

  if (state.downloadState === 'downloading' && !state.progress) {
    return <span className="text-xs text-comqute-muted">Starting...</span>;
  }

  if (state.downloadState === 'installed') {
    return (
      <>
        <TestModeSelector
          modelId={model.id}
          isTesting={isTesting}
          isPendingDeletion={isPendingDeletion}
          onTestGeneration={(mode) => onTestGeneration(model, mode)}
        />
        <button
          onClick={(e) => onRemoveClick(model, e)}
          disabled={isPendingDeletion}
          className="text-xs text-comqute-muted hover:text-status-error px-2 py-1 transition-colors duration-150 disabled:opacity-50"
          title="Remove model"
          data-testid={`model-remove-${model.id}-btn`}
        >
          {isPendingDeletion ? 'Removing...' : 'Remove'}
        </button>
      </>
    );
  }

  return null;
}

interface TestModeSelectorProps {
  modelId: string;
  isTesting: boolean;
  isPendingDeletion: boolean;
  onTestGeneration: (mode: TestMode) => void;
}

function TestModeSelector({
  modelId,
  isTesting,
  isPendingDeletion,
  onTestGeneration,
}: TestModeSelectorProps) {
  return (
    <div className="flex items-center gap-1">
      <Button
        size="sm"
        variant="ghost"
        onClick={() => onTestGeneration('quick')}
        disabled={isTesting || isPendingDeletion}
        className="text-xs px-2 py-1"
        data-testid={`model-quick-test-${modelId}-btn`}
        title="Quick test at 512x512"
      >
        {isTesting ? '...' : 'Quick'}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => onTestGeneration('hd')}
        disabled={isTesting || isPendingDeletion}
        className="text-xs px-2 py-1 text-comqute-fuchsia"
        data-testid={`model-hd-test-${modelId}-btn`}
        title="HD test at 1024x1024"
      >
        HD
      </Button>
    </div>
  );
}
