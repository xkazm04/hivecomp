import { motion, AnimatePresence } from 'framer-motion';
import { Button } from '@/components/ui/Button';
import { ProgressBar } from '@/components/ui/ProgressBar';
import type { ModelWithCompatibility } from '@/lib/gpu-compatibility';
import type { TestGenerationResult, BenchmarkResult, GenerationState, TestMode } from './types';
import { TEST_CONFIGS } from './types';

interface TestResultPanelProps {
  model: ModelWithCompatibility;
  isTesting: boolean;
  generationState: GenerationState | null;
  testResult?: TestGenerationResult;
  benchmark?: BenchmarkResult;
  expandedBenchmarkDetails: Set<string>;
  sdBinaryInstalled: boolean | null;
  onTestGeneration: (model: ModelWithCompatibility, mode: TestMode) => void;
  onToggleBenchmarkDetails: (modelId: string) => void;
}

export function TestResultPanel({
  model,
  isTesting,
  generationState,
  testResult,
  benchmark,
  expandedBenchmarkDetails,
  sdBinaryInstalled,
  onTestGeneration,
  onToggleBenchmarkDetails,
}: TestResultPanelProps) {
  const formatSpeed = (speed: number) => speed.toFixed(1);
  const formatTime = (ms: number) => (ms / 1000).toFixed(1);

  if (isTesting && generationState) {
    return (
      <div className="flex flex-col items-center py-4">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-5 h-5 border-2 border-comqute-fuchsia border-t-transparent rounded-full animate-spin" />
          <span className="text-comqute-muted">{generationState.message}</span>
        </div>
        {generationState.stage === 'generating' && (
          <div className="w-48">
            <ProgressBar
              value={(generationState.currentStep / generationState.totalSteps) * 100}
              size="sm"
              animated
            />
            <p className="text-xs text-comqute-muted text-center mt-1">
              Step {generationState.currentStep}/{generationState.totalSteps}
            </p>
          </div>
        )}
      </div>
    );
  }

  if (testResult) {
    return (
      <div>
        {/* Compact Summary Row */}
        <div
          className="flex items-center justify-between p-3 rounded-lg bg-comqute-surface/30 cursor-pointer transition-all duration-150 hover:bg-comqute-surface/50 group"
          onClick={() => onToggleBenchmarkDetails(model.id)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onToggleBenchmarkDetails(model.id);
            }
          }}
          tabIndex={0}
          role="button"
          aria-expanded={expandedBenchmarkDetails.has(model.id)}
        >
          <div className="flex items-center gap-4">
            {/* Thumbnail */}
            {testResult.success && testResult.imageBase64 ? (
              <div className="w-10 h-10 rounded overflow-hidden border border-comqute-border bg-comqute-darker flex-shrink-0">
                <img
                  src={`data:image/png;base64,${testResult.imageBase64}`}
                  alt="Test generation thumbnail"
                  className="w-full h-full object-cover"
                />
              </div>
            ) : (
              <div className="w-10 h-10 rounded bg-comqute-darker border border-comqute-border flex items-center justify-center flex-shrink-0">
                <span className="text-comqute-muted text-xs">N/A</span>
              </div>
            )}

            {/* Summary Text */}
            <div className="flex items-center gap-2 text-sm">
              {testResult.success && benchmark ? (
                <>
                  <span
                    className={`text-xs px-1.5 py-0.5 rounded ${testResult.testMode === 'hd' ? 'bg-comqute-fuchsia/20 text-comqute-fuchsia' : 'bg-comqute-cyan/20 text-comqute-cyan'}`}
                  >
                    {testResult.testMode === 'hd' ? 'HD' : 'Quick'}
                  </span>
                  <span className="text-comqute-cyan font-mono">
                    {formatSpeed(benchmark.yourSpeed)} img/min
                  </span>
                  <span className="text-comqute-muted">·</span>
                  <span
                    className={
                      benchmark.percentile >= 75
                        ? 'text-status-earning'
                        : benchmark.percentile >= 50
                          ? 'text-comqute-cyan'
                          : 'text-status-paused'
                    }
                  >
                    {benchmark.percentile}th percentile
                  </span>
                </>
              ) : (
                <span className="text-status-error">Test failed: {testResult.error}</span>
              )}
            </div>
          </div>

          {/* View Details Button */}
          <button className="flex items-center gap-1.5 text-xs text-comqute-muted group-hover:text-comqute-cyan transition-colors duration-150">
            {expandedBenchmarkDetails.has(model.id) ? 'Hide Details' : 'View Details'}
            <svg
              className={`w-4 h-4 transition-transform duration-200 ${expandedBenchmarkDetails.has(model.id) ? 'rotate-180' : ''}`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
        </div>

        {/* Expanded Benchmark Details */}
        <AnimatePresence>
          {expandedBenchmarkDetails.has(model.id) && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.4, 0, 0.2, 1] }}
              className="overflow-hidden"
            >
              <div className="grid grid-cols-3 gap-6 pt-4">
                {/* Generated Image */}
                <div>
                  <h4 className="text-sm font-medium text-white mb-3">Generated Image</h4>
                  {testResult.success && testResult.imageBase64 ? (
                    <div className="rounded-lg overflow-hidden border border-comqute-border bg-comqute-darker">
                      <img
                        src={`data:image/png;base64,${testResult.imageBase64}`}
                        alt="Test generation"
                        className="w-full h-auto max-h-48 object-contain"
                      />
                    </div>
                  ) : (
                    <div className="w-full h-32 rounded-lg bg-comqute-darker border border-comqute-border flex items-center justify-center">
                      <span className="text-comqute-muted text-sm">No image</span>
                    </div>
                  )}
                </div>

                {/* Test Results */}
                <div>
                  <h4 className="text-sm font-medium text-white mb-3">Test Results</h4>
                  {testResult.success ? (
                    <div className="space-y-2">
                      <div className="flex justify-between text-sm">
                        <span className="text-comqute-muted">Mode:</span>
                        <span
                          className={
                            testResult.testMode === 'hd'
                              ? 'text-comqute-fuchsia'
                              : 'text-comqute-cyan'
                          }
                        >
                          {TEST_CONFIGS[testResult.testMode].label}
                        </span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-comqute-muted">Resolution:</span>
                        <span className="text-white font-mono">
                          {TEST_CONFIGS[testResult.testMode].width}x
                          {TEST_CONFIGS[testResult.testMode].height}
                        </span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-comqute-muted">Generation time:</span>
                        <span className="text-white font-mono">
                          {formatTime(testResult.generationTimeMs)}s
                        </span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-comqute-muted">Status:</span>
                        <span className="text-status-earning">Success</span>
                      </div>
                    </div>
                  ) : (
                    <div className="p-3 bg-status-error/10 rounded-lg border border-status-error/30">
                      <p className="text-status-error text-sm">{testResult.error}</p>
                    </div>
                  )}
                </div>

                {/* Speed Comparison */}
                {benchmark && (
                  <div>
                    <h4 className="text-sm font-medium text-white mb-3">Speed vs Market</h4>
                    <div className="space-y-3">
                      <div>
                        <div className="flex justify-between text-xs mb-1">
                          <span className="text-comqute-muted">Your GPU</span>
                          <span className="text-comqute-cyan font-mono">
                            {formatSpeed(benchmark.yourSpeed)} img/min
                          </span>
                        </div>
                        <div className="h-2 bg-comqute-border rounded-full overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-comqute-cyan to-comqute-fuchsia rounded-full"
                            style={{
                              width: `${Math.min(100, (benchmark.yourSpeed / (benchmark.marketAvg * 2)) * 100)}%`,
                            }}
                          />
                        </div>
                      </div>
                      <div>
                        <div className="flex justify-between text-xs mb-1">
                          <span className="text-comqute-muted">Market Avg</span>
                          <span className="text-comqute-muted font-mono">
                            {formatSpeed(benchmark.marketAvg)} img/min
                          </span>
                        </div>
                        <div className="h-2 bg-comqute-border rounded-full overflow-hidden">
                          <div
                            className="h-full bg-comqute-muted/50 rounded-full"
                            style={{ width: '50%' }}
                          />
                        </div>
                      </div>
                      <p className="text-xs text-comqute-muted mt-2">
                        Your GPU is in the{' '}
                        <span
                          className={
                            benchmark.percentile >= 75
                              ? 'text-status-earning'
                              : benchmark.percentile >= 50
                                ? 'text-comqute-cyan'
                                : 'text-status-paused'
                          }
                        >
                          {benchmark.percentile}th percentile
                        </span>{' '}
                        for this model.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  }

  // No test results yet
  return (
    <div className="text-center py-4">
      <p className="text-comqute-muted text-sm mb-3">
        Run a test to see generation speed and compare with market.
      </p>
      <div className="flex items-center justify-center gap-3">
        <Button
          size="sm"
          onClick={() => onTestGeneration(model, 'quick')}
          disabled={sdBinaryInstalled === false}
          data-testid={`model-run-quick-test-${model.id}-btn`}
        >
          Quick Test (512px)
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => onTestGeneration(model, 'hd')}
          disabled={sdBinaryInstalled === false}
          className="border-comqute-fuchsia/50 text-comqute-fuchsia hover:bg-comqute-fuchsia/10"
          data-testid={`model-run-hd-test-${model.id}-btn`}
        >
          HD Test (1024px)
        </Button>
      </div>
      {sdBinaryInstalled === false && (
        <p className="text-xs text-status-paused mt-2">Install sd.cpp binary first</p>
      )}
    </div>
  );
}
