import { useState, useMemo, useEffect, useRef } from 'react';
import { cn } from '@/lib/cn';
import { MODEL_CATALOG, type ModelInfo } from '@/lib/model-catalog';
import { useModelDownload } from '@/hooks/useModelDownload';
import {
  useTestQueue,
  COMPLEXITY_PROMPTS,
  type TestResolution,
  type TestComplexity,
  type TestResult,
  type TestConfig,
} from './useTestQueue';
import {
  PlayIcon,
  TrashIcon,
  CheckCircleIcon,
  CloseIcon,
  ClockIcon,
} from '@/components/ui/icons';

// Resolution options
const RESOLUTION_OPTIONS: { value: TestResolution; label: string }[] = [
  { value: '512x512', label: '512\u00d7512' },
  { value: '768x768', label: '768\u00d7768' },
  { value: '1024x1024', label: '1024\u00d71024' },
];

// Step presets
const STEP_PRESETS = [4, 8, 12, 20, 28, 30];

// Complexity options
const COMPLEXITY_OPTIONS: { value: TestComplexity; label: string; description: string }[] = [
  { value: 'simple', label: 'Simple', description: 'Basic prompt (sunset scene)' },
  { value: 'medium', label: 'Medium', description: 'Detailed scene description' },
  { value: 'complex', label: 'Complex', description: 'Highly detailed fantasy art prompt' },
];

type PromptMode = 'preset' | 'custom';

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

interface TestConfigFormProps {
  installedModels: ModelInfo[];
  onAddTest: (model: ModelInfo, config: Omit<TestConfig, 'modelId' | 'modelFilename' | 'modelType' | 'modelName'>) => void;
  onCompare: (models: ModelInfo[], config: Omit<TestConfig, 'modelId' | 'modelFilename' | 'modelType' | 'modelName' | 'batchId'>) => void;
  isDisabled: boolean;
}

function TestConfigForm({ installedModels, onAddTest, onCompare, isDisabled }: TestConfigFormProps) {
  const [selectedModelIds, setSelectedModelIds] = useState<Set<string>>(
    () => new Set(installedModels[0] ? [installedModels[0].id] : [])
  );
  const [resolution, setResolution] = useState<TestResolution>('1024x1024');
  const [steps, setSteps] = useState(20);
  const [complexity, setComplexity] = useState<TestComplexity>('simple');
  const [promptMode, setPromptMode] = useState<PromptMode>('preset');
  const [customPrompt, setCustomPrompt] = useState('');

  const resolvedPrompt =
    promptMode === 'custom' ? customPrompt.trim() : COMPLEXITY_PROMPTS[complexity];

  const selectedModels = installedModels.filter((m) => selectedModelIds.has(m.id));
  const canAddTest = selectedModels.length >= 1 && resolvedPrompt.length > 0;
  const canCompare = selectedModels.length >= 2 && resolvedPrompt.length > 0;

  const toggleModel = (modelId: string) => {
    setSelectedModelIds((prev) => {
      const next = new Set(prev);
      if (next.has(modelId)) {
        next.delete(modelId);
      } else {
        next.add(modelId);
      }
      return next;
    });
  };

  const toggleAll = () => {
    if (selectedModelIds.size === installedModels.length) {
      setSelectedModelIds(new Set());
    } else {
      setSelectedModelIds(new Set(installedModels.map((m) => m.id)));
    }
  };

  const buildConfig = (): Omit<TestConfig, 'modelId' | 'modelFilename' | 'modelType' | 'modelName'> => ({
    resolution,
    steps,
    complexity,
    prompt: resolvedPrompt,
    batchId: null,
  });

  const handleAddTest = () => {
    if (selectedModels.length === 1) {
      onAddTest(selectedModels[0], buildConfig());
    } else {
      // When multiple selected, add individually (no batch)
      selectedModels.forEach((model) => {
        onAddTest(model, buildConfig());
      });
    }
  };

  const handleCompare = () => {
    if (canCompare) {
      onCompare(selectedModels, buildConfig());
    }
  };

  const handleAddAllResolutions = () => {
    if (selectedModels.length === 1) {
      RESOLUTION_OPTIONS.forEach(({ value }) => {
        onAddTest(selectedModels[0], { ...buildConfig(), resolution: value });
      });
    }
  };

  if (installedModels.length === 0) {
    return (
      <div className="p-6 bg-comqute-surface/50 rounded-lg border border-comqute-border text-center">
        <p className="text-comqute-muted">
          No models installed. Download models from the Models section to start testing.
        </p>
      </div>
    );
  }

  return (
    <div className="p-4 bg-comqute-surface rounded-lg border border-comqute-border space-y-4">
      <h3 className="text-lg font-medium text-white">Configure Test</h3>

      {/* Model Selection - Checkboxes */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="block text-sm font-medium text-comqute-muted">Models</label>
          {installedModels.length > 1 && (
            <button
              onClick={toggleAll}
              className="text-xs text-comqute-cyan hover:text-comqute-cyan/80 transition-colors"
            >
              {selectedModelIds.size === installedModels.length ? 'Deselect All' : 'Select All'}
            </button>
          )}
        </div>
        <div className="space-y-1">
          {installedModels.map((model) => (
            <label
              key={model.id}
              className={cn(
                'flex items-center gap-3 px-3 py-2 rounded-lg cursor-pointer transition-colors',
                selectedModelIds.has(model.id)
                  ? 'bg-comqute-cyan/10 border border-comqute-cyan/30'
                  : 'bg-comqute-dark border border-transparent hover:bg-comqute-surface'
              )}
            >
              <input
                type="checkbox"
                checked={selectedModelIds.has(model.id)}
                onChange={() => toggleModel(model.id)}
                className="w-4 h-4 rounded border-2 border-comqute-border accent-comqute-cyan"
              />
              <span className="flex-1">
                <span className="text-sm font-medium text-white">{model.name}</span>
                <span className="text-xs text-comqute-muted ml-2">
                  {model.type} &middot; {model.sizeGb} GB
                </span>
              </span>
            </label>
          ))}
        </div>
      </div>

      {/* Prompt Mode Toggle */}
      <div>
        <label className="block text-sm font-medium text-comqute-muted mb-2">Prompt</label>
        <div className="flex gap-2 mb-3">
          {(['preset', 'custom'] as PromptMode[]).map((mode) => (
            <button
              key={mode}
              onClick={() => setPromptMode(mode)}
              className={cn(
                'flex-1 px-3 py-2 rounded-lg text-sm font-medium transition-colors',
                promptMode === mode
                  ? 'bg-comqute-cyan text-black'
                  : 'bg-comqute-dark text-comqute-muted hover:bg-comqute-surface hover:text-white'
              )}
            >
              {mode === 'preset' ? 'Preset' : 'Custom Prompt'}
            </button>
          ))}
        </div>

        {promptMode === 'preset' ? (
          <div className="space-y-2">
            {COMPLEXITY_OPTIONS.map(({ value, label, description }) => (
              <button
                key={value}
                onClick={() => setComplexity(value)}
                className={cn(
                  'w-full px-3 py-2 rounded-lg text-left transition-colors',
                  complexity === value
                    ? 'bg-comqute-fuchsia/20 border-2 border-comqute-fuchsia'
                    : 'bg-comqute-dark border-2 border-transparent hover:bg-comqute-surface'
                )}
              >
                <span className="font-medium text-white">{label}</span>
                <span className="block text-xs text-comqute-muted">{description}</span>
              </button>
            ))}
            {/* Resolved prompt preview */}
            <div className="px-3 py-2 bg-comqute-dark/50 rounded-lg">
              <p className="text-xs text-comqute-muted italic">
                &ldquo;{COMPLEXITY_PROMPTS[complexity]}&rdquo;
              </p>
            </div>
          </div>
        ) : (
          <div>
            <textarea
              value={customPrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
              placeholder="Describe what you want to generate..."
              rows={3}
              className="w-full px-3 py-2 bg-comqute-dark border border-comqute-border rounded-lg text-white placeholder:text-comqute-muted/50 focus:outline-none focus:ring-2 focus:ring-comqute-cyan resize-y min-h-[60px] max-h-[160px]"
            />
            <div className="flex justify-end mt-1">
              <span className="text-xs text-comqute-muted">{customPrompt.length} chars</span>
            </div>
          </div>
        )}
      </div>

      {/* Resolution */}
      <div>
        <label className="block text-sm font-medium text-comqute-muted mb-2">Resolution</label>
        <div className="flex gap-2">
          {RESOLUTION_OPTIONS.map(({ value, label }) => (
            <button
              key={value}
              onClick={() => setResolution(value)}
              className={cn(
                'flex-1 px-3 py-2 rounded-lg text-sm font-medium transition-colors',
                resolution === value
                  ? 'bg-comqute-cyan text-black'
                  : 'bg-comqute-dark text-comqute-muted hover:bg-comqute-surface hover:text-white'
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Steps */}
      <div>
        <label className="block text-sm font-medium text-comqute-muted mb-2">
          Steps: <span className="text-white">{steps}</span>
        </label>
        <div className="flex gap-2 mb-2">
          {STEP_PRESETS.map((preset) => (
            <button
              key={preset}
              onClick={() => setSteps(preset)}
              className={cn(
                'px-3 py-1 rounded text-sm font-medium transition-colors',
                steps === preset
                  ? 'bg-comqute-fuchsia text-white'
                  : 'bg-comqute-dark text-comqute-muted hover:bg-comqute-surface hover:text-white'
              )}
            >
              {preset}
            </button>
          ))}
        </div>
        <input
          type="range"
          min="1"
          max="50"
          value={steps}
          onChange={(e) => setSteps(Number(e.target.value))}
          className="w-full accent-comqute-fuchsia"
        />
      </div>

      {/* Action Buttons */}
      <div className="flex gap-3 pt-2">
        <button
          onClick={handleAddTest}
          disabled={isDisabled || !canAddTest}
          className={cn(
            'flex-1 flex items-center justify-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors',
            isDisabled || !canAddTest
              ? 'bg-comqute-surface text-comqute-muted cursor-not-allowed'
              : 'bg-comqute-cyan text-black hover:bg-comqute-cyan/80'
          )}
        >
          <PlayIcon className="w-4 h-4" />
          Add Test{selectedModels.length > 1 ? `s (${selectedModels.length})` : ''}
        </button>
        {installedModels.length >= 2 && (
          <button
            onClick={handleCompare}
            disabled={isDisabled || !canCompare}
            className={cn(
              'flex items-center justify-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors',
              isDisabled || !canCompare
                ? 'bg-comqute-surface text-comqute-muted cursor-not-allowed'
                : 'bg-comqute-fuchsia text-white hover:bg-comqute-fuchsia/80'
            )}
            title="Run the same prompt on all selected models for comparison"
          >
            Compare Selected
          </button>
        )}
        {selectedModels.length === 1 && (
          <button
            onClick={handleAddAllResolutions}
            disabled={isDisabled || !canAddTest}
            className={cn(
              'flex items-center justify-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors text-sm',
              isDisabled || !canAddTest
                ? 'bg-comqute-surface text-comqute-muted cursor-not-allowed'
                : 'bg-comqute-dark text-comqute-muted hover:bg-comqute-surface hover:text-white border border-comqute-border'
            )}
            title="Add tests for all resolutions"
          >
            All Sizes
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Result cards ────────────────────────────────────────────────────────────

interface TestResultCardProps {
  result: TestResult;
  onRemove: () => void;
  progress?: { stage: string; current_step: number; total_steps: number; message: string } | null;
  compact?: boolean;
}

function TestResultCard({ result, onRemove, progress, compact }: TestResultCardProps) {
  const statusColors = {
    pending: 'text-yellow-500',
    running: 'text-comqute-cyan',
    completed: 'text-emerald-500',
    failed: 'text-red-500',
  };

  const statusIcons = {
    pending: <ClockIcon className="w-4 h-4" />,
    running: (
      <div className="w-4 h-4 border-2 border-comqute-cyan border-t-transparent rounded-full animate-spin" />
    ),
    completed: <CheckCircleIcon className="w-4 h-4" />,
    failed: <CloseIcon className="w-4 h-4" />,
  };

  const imgSize = compact ? 'w-32 h-32' : 'w-64 h-64';

  return (
    <div
      className={cn(
        'p-4 rounded-lg border transition-all',
        result.status === 'running'
          ? 'bg-comqute-surface border-comqute-cyan'
          : 'bg-comqute-surface/50 border-comqute-border'
      )}
    >
      <div className="flex items-start justify-between mb-3">
        <div>
          <div className="flex items-center gap-2">
            <h4 className="font-medium text-white">{result.config.modelName}</h4>
            {result.config.batchId && (
              <span className="px-1.5 py-0.5 text-[10px] font-medium bg-comqute-fuchsia/20 text-comqute-fuchsia rounded">
                Comparison
              </span>
            )}
          </div>
          <p className="text-sm text-comqute-muted">
            {result.config.resolution} &bull; {result.config.steps} steps
          </p>
          <p className="text-xs text-comqute-muted/70 mt-0.5 max-w-md truncate">
            &ldquo;{result.config.prompt}&rdquo;
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className={cn('flex items-center gap-1 text-sm', statusColors[result.status])}>
            {statusIcons[result.status]}
            {result.status}
          </span>
          {(result.status === 'pending' ||
            result.status === 'completed' ||
            result.status === 'failed') && (
            <button
              onClick={onRemove}
              className="p-1 text-comqute-muted hover:text-red-500 transition-colors"
              title="Remove"
            >
              <TrashIcon className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Progress bar for running tests */}
      {result.status === 'running' && progress && (
        <div className="mb-3">
          <div className="flex justify-between text-xs text-comqute-muted mb-1">
            <span>{progress.message}</span>
            <span>
              {progress.current_step}/{progress.total_steps}
            </span>
          </div>
          <div className="h-2 bg-comqute-dark rounded-full overflow-hidden">
            <div
              className="h-full bg-comqute-cyan transition-all duration-300"
              style={{ width: `${(progress.current_step / progress.total_steps) * 100}%` }}
            />
          </div>
        </div>
      )}

      {/* Result image and stats */}
      {result.status === 'completed' && result.imageBase64 && (
        <div className="flex gap-4">
          <div
            className={cn(imgSize, 'rounded-lg overflow-hidden bg-comqute-dark flex-shrink-0')}
          >
            <img
              src={`data:image/png;base64,${result.imageBase64}`}
              alt="Generated test image"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="flex-1 space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-comqute-muted text-sm">Generation time:</span>
              <span className="text-white font-mono font-medium">
                {result.generationTimeMs ? formatDuration(result.generationTimeMs) : 'N/A'}
              </span>
            </div>
            {result.generationTimeMs && (
              <div className="flex items-center gap-2">
                <span className="text-comqute-muted text-sm">Speed:</span>
                <span className="text-white font-mono font-medium">
                  {(60000 / result.generationTimeMs).toFixed(2)} img/min
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Error message */}
      {result.status === 'failed' && result.error && (
        <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg">
          <p className="text-sm text-red-400">{result.error}</p>
        </div>
      )}
    </div>
  );
}

// ─── Comparison View ─────────────────────────────────────────────────────────

interface ComparisonCardProps {
  result: TestResult;
  isFastest: boolean;
}

function ComparisonCard({ result, isFastest }: ComparisonCardProps) {
  return (
    <div className="bg-comqute-surface/50 rounded-lg border border-comqute-border overflow-hidden">
      <div className="p-3">
        <div className="flex items-center justify-between mb-2">
          <h5 className="text-sm font-medium text-white truncate">{result.config.modelName}</h5>
          {isFastest && (
            <span className="px-1.5 py-0.5 text-[10px] font-bold bg-emerald-500/20 text-emerald-400 rounded flex-shrink-0">
              Fastest
            </span>
          )}
        </div>

        {result.status === 'completed' && result.imageBase64 ? (
          <>
            <div className="aspect-square rounded-lg overflow-hidden bg-comqute-dark mb-2">
              <img
                src={`data:image/png;base64,${result.imageBase64}`}
                alt={`${result.config.modelName} result`}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="flex justify-between text-xs text-comqute-muted">
              <span>
                {result.generationTimeMs ? formatDuration(result.generationTimeMs) : 'N/A'}
              </span>
              {result.generationTimeMs && (
                <span>{(60000 / result.generationTimeMs).toFixed(2)} img/min</span>
              )}
            </div>
          </>
        ) : result.status === 'running' ? (
          <div className="aspect-square rounded-lg bg-comqute-dark flex items-center justify-center">
            <div className="w-8 h-8 border-2 border-comqute-cyan border-t-transparent rounded-full animate-spin" />
          </div>
        ) : result.status === 'failed' ? (
          <div className="aspect-square rounded-lg bg-red-500/5 border border-red-500/20 flex items-center justify-center p-3">
            <p className="text-xs text-red-400 text-center">{result.error || 'Failed'}</p>
          </div>
        ) : (
          <div className="aspect-square rounded-lg bg-comqute-dark flex items-center justify-center">
            <ClockIcon className="w-6 h-6 text-comqute-muted" />
          </div>
        )}
      </div>
    </div>
  );
}

interface ComparisonGroupProps {
  batchId: string;
  results: TestResult[];
}

function ComparisonGroup({ batchId: _batchId, results }: ComparisonGroupProps) {
  const completedResults = results.filter(
    (r) => r.status === 'completed' && r.generationTimeMs != null
  );
  const fastestTime =
    completedResults.length > 0
      ? Math.min(...completedResults.map((r) => r.generationTimeMs!))
      : null;
  const allDone = results.every((r) => r.status === 'completed' || r.status === 'failed');
  const completedCount = results.filter(
    (r) => r.status === 'completed' || r.status === 'failed'
  ).length;

  const prompt = results[0]?.config.prompt || '';
  const resolution = results[0]?.config.resolution || '';
  const steps = results[0]?.config.steps || 0;

  // Responsive grid cols based on model count
  const gridCols =
    results.length === 2
      ? 'grid-cols-2'
      : results.length === 3
        ? 'grid-cols-3'
        : 'grid-cols-2 lg:grid-cols-4';

  return (
    <div className="p-4 bg-comqute-surface rounded-lg border border-comqute-border space-y-3">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm text-white max-w-lg truncate">&ldquo;{prompt}&rdquo;</p>
          <p className="text-xs text-comqute-muted mt-0.5">
            {resolution} &bull; {steps} steps &bull; {results.length} model
            {results.length !== 1 ? 's' : ''}
          </p>
        </div>
        <span
          className={cn(
            'text-xs px-2 py-0.5 rounded',
            allDone
              ? 'bg-emerald-500/20 text-emerald-400'
              : 'bg-comqute-cyan/20 text-comqute-cyan'
          )}
        >
          {allDone ? 'Complete' : `${completedCount}/${results.length}`}
        </span>
      </div>

      <div className={cn('grid gap-3', gridCols)}>
        {results.map((result) => (
          <ComparisonCard
            key={result.id}
            result={result}
            isFastest={
              fastestTime != null &&
              result.status === 'completed' &&
              result.generationTimeMs === fastestTime &&
              completedResults.length > 1
            }
          />
        ))}
      </div>
    </div>
  );
}

function ComparisonView({ queue }: { queue: TestResult[] }) {
  // Group by batchId, only include items that have a batchId
  const batches = useMemo(() => {
    const map = new Map<string, TestResult[]>();
    for (const item of queue) {
      if (item.config.batchId) {
        const list = map.get(item.config.batchId) || [];
        list.push(item);
        map.set(item.config.batchId, list);
      }
    }
    // Return as array, most recent first
    return Array.from(map.entries())
      .reverse()
      .map(([batchId, results]) => ({ batchId, results }));
  }, [queue]);

  if (batches.length === 0) {
    return (
      <div className="p-8 text-center text-comqute-muted">
        <p>No comparison batches yet.</p>
        <p className="text-xs mt-1">
          Select 2+ models and click &ldquo;Compare Selected&rdquo; to create a side-by-side
          comparison.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {batches.map(({ batchId, results }) => (
        <ComparisonGroup key={batchId} batchId={batchId} results={results} />
      ))}
    </div>
  );
}

// ─── Results View with Tab Switcher ──────────────────────────────────────────

type ResultsTab = 'queue' | 'compare';

function ResultsView({
  queue,
  currentProgress,
  removeTest,
}: {
  queue: TestResult[];
  currentProgress: ReturnType<typeof useTestQueue>['currentProgress'];
  removeTest: (id: string) => void;
}) {
  const hasBatches = queue.some((t) => t.config.batchId);
  const [activeTab, setActiveTab] = useState<ResultsTab>('queue');
  const prevBatchCountRef = useRef(0);

  // Auto-switch to Compare tab when a new batch is added
  useEffect(() => {
    const batchIds = new Set(queue.filter((t) => t.config.batchId).map((t) => t.config.batchId));
    const batchCount = batchIds.size;
    if (batchCount > prevBatchCountRef.current) {
      setActiveTab('compare');
    }
    prevBatchCountRef.current = batchCount;
  }, [queue]);

  return (
    <div>
      {/* Tab switcher — only show if there are batches */}
      {hasBatches && (
        <div className="flex gap-1 mb-4 p-1 bg-comqute-dark rounded-lg w-fit">
          {(['queue', 'compare'] as ResultsTab[]).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={cn(
                'px-4 py-1.5 rounded-md text-sm font-medium transition-colors',
                activeTab === tab
                  ? 'bg-comqute-surface text-white'
                  : 'text-comqute-muted hover:text-white'
              )}
            >
              {tab === 'queue' ? 'Queue' : 'Compare'}
            </button>
          ))}
        </div>
      )}

      {activeTab === 'queue' || !hasBatches ? (
        <div className="space-y-3">
          {queue.length === 0 ? (
            <div className="p-8 text-center text-comqute-muted">
              <p>No tests in queue. Configure and add a test above to get started.</p>
            </div>
          ) : (
            queue.map((result) => (
              <TestResultCard
                key={result.id}
                result={result}
                onRemove={() => removeTest(result.id)}
                progress={result.status === 'running' ? currentProgress : null}
              />
            ))
          )}
        </div>
      ) : (
        <ComparisonView queue={queue} />
      )}
    </div>
  );
}

// ─── Main Section ────────────────────────────────────────────────────────────

export function TestingSection() {
  const { modelStates } = useModelDownload();
  const {
    queue,
    isRunning,
    currentProgress,
    addTest,
    addComparisonBatch,
    removeTest,
    clearCompleted,
    clearAll,
    getQueueStats,
  } = useTestQueue();

  // Get installed models from the model states
  const installedModels = useMemo(() => {
    return MODEL_CATALOG.filter((model) => {
      const state = modelStates[model.id];
      return state?.downloadState === 'installed';
    });
  }, [modelStates]);

  const stats = getQueueStats();

  const handleAddTest = (
    model: ModelInfo,
    config: Omit<TestConfig, 'modelId' | 'modelFilename' | 'modelType' | 'modelName'>
  ) => {
    addTest(model, config);
  };

  const handleCompare = (
    models: ModelInfo[],
    config: Omit<TestConfig, 'modelId' | 'modelFilename' | 'modelType' | 'modelName' | 'batchId'>
  ) => {
    addComparisonBatch(models, config);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-xl font-semibold text-white mb-2">Model Testing</h2>
        <p className="text-comqute-muted">
          Test your installed models with different configurations. Select multiple models and
          compare results side-by-side.
        </p>
      </div>

      {/* Test Configuration Form */}
      <TestConfigForm
        installedModels={installedModels}
        onAddTest={handleAddTest}
        onCompare={handleCompare}
        isDisabled={false}
      />

      {/* Queue Stats & Controls */}
      {queue.length > 0 && (
        <div className="flex items-center justify-between p-3 bg-comqute-surface/50 rounded-lg border border-comqute-border">
          <div className="flex items-center gap-4 text-sm">
            <span className="text-comqute-muted">
              Queue: <span className="text-white font-medium">{stats.pending} pending</span>
            </span>
            {stats.running > 0 && (
              <span className="text-comqute-cyan">
                <span className="inline-block w-2 h-2 bg-comqute-cyan rounded-full animate-pulse mr-1" />
                Running
              </span>
            )}
            {stats.completed > 0 && (
              <span className="text-emerald-500">{stats.completed} completed</span>
            )}
            {stats.failed > 0 && <span className="text-red-500">{stats.failed} failed</span>}
          </div>
          <div className="flex gap-2">
            {(stats.completed > 0 || stats.failed > 0) && (
              <button
                onClick={clearCompleted}
                className="px-3 py-1 text-sm text-comqute-muted hover:text-white transition-colors"
              >
                Clear Finished
              </button>
            )}
            <button
              onClick={clearAll}
              disabled={isRunning && stats.pending === 0}
              className="px-3 py-1 text-sm text-red-500 hover:text-red-400 transition-colors disabled:opacity-50"
            >
              Clear All
            </button>
          </div>
        </div>
      )}

      {/* Results with Tab Switcher */}
      <ResultsView queue={queue} currentProgress={currentProgress} removeTest={removeTest} />

      {/* Info Section */}
      <div className="p-4 bg-comqute-surface/30 rounded-lg border border-comqute-border/50">
        <h4 className="text-sm font-medium text-white mb-2">Testing Tips</h4>
        <ul className="text-sm text-comqute-muted space-y-1">
          <li>&bull; Tests run one at a time to avoid GPU contention and ensure accurate timing</li>
          <li>
            &bull; Higher steps and resolution = better quality but longer generation time
          </li>
          <li>&bull; Flux models perform best at 1024&times;1024 resolution</li>
          <li>&bull; SD 1.5 and SDXL Turbo work well at 512&times;512 for quick tests</li>
          <li>
            &bull; Use &ldquo;Compare Selected&rdquo; with 2+ models to see which performs best on
            the same prompt
          </li>
        </ul>
      </div>
    </div>
  );
}
