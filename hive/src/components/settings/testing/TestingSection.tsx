import { useState, useMemo } from 'react';
import { cn } from '@/lib/cn';
import { MODEL_CATALOG, type ModelInfo } from '@/lib/model-catalog';
import { useModelDownload } from '@/components/settings/models/useModelDownload';
import { useTestQueue, type TestResolution, type TestComplexity, type TestResult } from './useTestQueue';
import {
  PlayIcon,
  TrashIcon,
  CheckCircleIcon,
  CloseIcon,
  ClockIcon,
} from '@/components/ui/icons';

// Resolution options
const RESOLUTION_OPTIONS: { value: TestResolution; label: string }[] = [
  { value: '512x512', label: '512×512' },
  { value: '768x768', label: '768×768' },
  { value: '1024x1024', label: '1024×1024' },
];

// Step presets
const STEP_PRESETS = [4, 8, 12, 20, 28, 30];

// Complexity options
const COMPLEXITY_OPTIONS: { value: TestComplexity; label: string; description: string }[] = [
  { value: 'simple', label: 'Simple', description: 'Basic prompt (sunset scene)' },
  { value: 'medium', label: 'Medium', description: 'Detailed scene description' },
  { value: 'complex', label: 'Complex', description: 'Highly detailed fantasy art prompt' },
];

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

interface TestConfigFormProps {
  installedModels: ModelInfo[];
  onAddTest: (model: ModelInfo, resolution: TestResolution, steps: number, complexity: TestComplexity) => void;
  isDisabled: boolean;
}

function TestConfigForm({ installedModels, onAddTest, isDisabled }: TestConfigFormProps) {
  const [selectedModelId, setSelectedModelId] = useState<string>(installedModels[0]?.id || '');
  const [resolution, setResolution] = useState<TestResolution>('512x512');
  const [steps, setSteps] = useState(20);
  const [complexity, setComplexity] = useState<TestComplexity>('simple');

  const selectedModel = installedModels.find((m) => m.id === selectedModelId);

  const handleAddTest = () => {
    if (selectedModel) {
      onAddTest(selectedModel, resolution, steps, complexity);
    }
  };

  const handleAddAllResolutions = () => {
    if (selectedModel) {
      RESOLUTION_OPTIONS.forEach(({ value }) => {
        onAddTest(selectedModel, value, steps, complexity);
      });
    }
  };

  if (installedModels.length === 0) {
    return (
      <div className="p-6 bg-comqute-surface/50 rounded-lg border border-comqute-border text-center">
        <p className="text-comqute-muted">No models installed. Download models from the Models section to start testing.</p>
      </div>
    );
  }

  return (
    <div className="p-4 bg-comqute-surface rounded-lg border border-comqute-border space-y-4">
      <h3 className="text-lg font-medium text-white">Configure Test</h3>

      {/* Model Selection */}
      <div>
        <label className="block text-sm font-medium text-comqute-muted mb-2">Model</label>
        <select
          value={selectedModelId}
          onChange={(e) => setSelectedModelId(e.target.value)}
          className="w-full px-3 py-2 bg-comqute-dark border border-comqute-border rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-comqute-cyan"
        >
          {installedModels.map((model) => (
            <option key={model.id} value={model.id}>
              {model.name} ({model.type})
            </option>
          ))}
        </select>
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

      {/* Complexity */}
      <div>
        <label className="block text-sm font-medium text-comqute-muted mb-2">Prompt Complexity</label>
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
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex gap-3 pt-2">
        <button
          onClick={handleAddTest}
          disabled={isDisabled || !selectedModel}
          className={cn(
            'flex-1 flex items-center justify-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors',
            isDisabled || !selectedModel
              ? 'bg-comqute-surface text-comqute-muted cursor-not-allowed'
              : 'bg-comqute-cyan text-black hover:bg-comqute-cyan/80'
          )}
        >
          <PlayIcon className="w-4 h-4" />
          Add Test
        </button>
        <button
          onClick={handleAddAllResolutions}
          disabled={isDisabled || !selectedModel}
          className={cn(
            'flex items-center justify-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors',
            isDisabled || !selectedModel
              ? 'bg-comqute-surface text-comqute-muted cursor-not-allowed'
              : 'bg-comqute-fuchsia text-white hover:bg-comqute-fuchsia/80'
          )}
          title="Add tests for all resolutions"
        >
          Add All Sizes
        </button>
      </div>
    </div>
  );
}

interface TestResultCardProps {
  result: TestResult;
  onRemove: () => void;
  progress?: { stage: string; current_step: number; total_steps: number; message: string } | null;
}

function TestResultCard({ result, onRemove, progress }: TestResultCardProps) {
  const statusColors = {
    pending: 'text-yellow-500',
    running: 'text-comqute-cyan',
    completed: 'text-emerald-500',
    failed: 'text-red-500',
  };

  const statusIcons = {
    pending: <ClockIcon className="w-4 h-4" />,
    running: <div className="w-4 h-4 border-2 border-comqute-cyan border-t-transparent rounded-full animate-spin" />,
    completed: <CheckCircleIcon className="w-4 h-4" />,
    failed: <CloseIcon className="w-4 h-4" />,
  };

  return (
    <div className={cn(
      'p-4 rounded-lg border transition-all',
      result.status === 'running' ? 'bg-comqute-surface border-comqute-cyan' : 'bg-comqute-surface/50 border-comqute-border'
    )}>
      <div className="flex items-start justify-between mb-3">
        <div>
          <h4 className="font-medium text-white">{result.config.modelName}</h4>
          <p className="text-sm text-comqute-muted">
            {result.config.resolution} • {result.config.steps} steps • {result.config.complexity}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className={cn('flex items-center gap-1 text-sm', statusColors[result.status])}>
            {statusIcons[result.status]}
            {result.status}
          </span>
          {(result.status === 'pending' || result.status === 'completed' || result.status === 'failed') && (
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
            <span>{progress.current_step}/{progress.total_steps}</span>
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
          <div className="w-32 h-32 rounded-lg overflow-hidden bg-comqute-dark flex-shrink-0">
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

export function TestingSection() {
  const { modelStates } = useModelDownload();
  const {
    queue,
    isRunning,
    currentProgress,
    addTest,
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

  const handleAddTest = (model: ModelInfo, resolution: TestResolution, steps: number, complexity: TestComplexity) => {
    addTest(model, { resolution, steps, complexity });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-xl font-semibold text-white mb-2">Model Testing</h2>
        <p className="text-comqute-muted">
          Test your installed models with different configurations. Tests run sequentially to ensure accurate benchmarks.
        </p>
      </div>

      {/* Test Configuration Form */}
      <TestConfigForm
        installedModels={installedModels}
        onAddTest={handleAddTest}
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
            {stats.failed > 0 && (
              <span className="text-red-500">{stats.failed} failed</span>
            )}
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

      {/* Test Results */}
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

      {/* Info Section */}
      <div className="p-4 bg-comqute-surface/30 rounded-lg border border-comqute-border/50">
        <h4 className="text-sm font-medium text-white mb-2">Testing Tips</h4>
        <ul className="text-sm text-comqute-muted space-y-1">
          <li>• Tests run one at a time to avoid GPU contention and ensure accurate timing</li>
          <li>• Higher steps and resolution = better quality but longer generation time</li>
          <li>• Flux models perform best at 1024×1024 resolution</li>
          <li>• SD 1.5 and SDXL Turbo work well at 512×512 for quick tests</li>
        </ul>
      </div>
    </div>
  );
}
