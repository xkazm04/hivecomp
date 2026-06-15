import { useEffect, useCallback, useState, useRef } from 'react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  type CardProminence,
} from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Sparkline } from '@/components/ui/Sparkline';
import { useBenchmarkStore, useGpuStore } from '@/stores';
import { cn } from '@/lib/cn';
import type { DetailedBenchmarkResult } from '@/types/benchmark';

interface BenchmarkPanelProps {
  prominence?: CardProminence;
}

/**
 * Tracks wall-clock seconds elapsed while `active` is true, resetting to 0 on
 * each new active window. Used to give honest "how long has this been running"
 * feedback during a benchmark that exposes no real progress percentage.
 */
function useElapsedSeconds(active: boolean): number {
  const [elapsed, setElapsed] = useState(0);
  const startedAtRef = useRef<number | null>(null);

  useEffect(() => {
    if (!active) {
      startedAtRef.current = null;
      setElapsed(0);
      return;
    }
    startedAtRef.current = Date.now();
    setElapsed(0);
    const id = setInterval(() => {
      if (startedAtRef.current !== null) {
        setElapsed(Math.floor((Date.now() - startedAtRef.current) / 1000));
      }
    }, 1000);
    return () => clearInterval(id);
  }, [active]);

  return elapsed;
}

/** Formats a second count as m:ss (e.g. 0:42, 2:07). */
function formatElapsed(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

export function BenchmarkPanel({ prominence }: BenchmarkPanelProps) {
  const selectedDevice = useGpuStore((s) => s.selectedDevice);
  const {
    isRunning,
    progress,
    currentResult,
    error,
    history,
    runBenchmark,
    loadHistory,
    clearHistory,
    reset,
  } = useBenchmarkStore();

  // Load history on mount
  useEffect(() => {
    loadHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRunBenchmark = useCallback(() => {
    if (selectedDevice?.id) {
      runBenchmark(selectedDevice.id);
    }
  }, [selectedDevice, runBenchmark]);

  const handleReset = useCallback(() => {
    reset();
  }, [reset]);

  const canRunBenchmark = selectedDevice && !isRunning;
  const showResults = progress.phase === 'complete' && currentResult;

  // Honest elapsed-time readout for the running state. The backend benchmark
  // emits no per-phase progress, so instead of a fabricated percentage we show a
  // live elapsed timer alongside an indeterminate indicator.
  const elapsedSeconds = useElapsedSeconds(isRunning);

  return (
    <Card
      className="h-full flex flex-col"
      prominence={prominence}
      data-testid="benchmark-panel"
      role="region"
      aria-label="GPU performance benchmark"
      aria-roledescription="benchmark-panel"
    >
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-fluid-base">
            <svg
              className="w-5 h-5 text-hive-yellow"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="M22 12h-4l-3 9L9 3l-3 9H2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Performance Benchmark
          </CardTitle>
          {showResults && (
            <button
              onClick={handleReset}
              className="text-xs text-comqute-muted hover:text-white transition-colors"
              data-testid="benchmark-reset-btn"
            >
              Run Again
            </button>
          )}
        </div>
      </CardHeader>
      <CardContent className="flex-1 flex flex-col gap-3">
        {/* Idle State - Show run button */}
        {progress.phase === 'idle' && (
          <div className="flex-1 flex flex-col items-center justify-center gap-4">
            <div className="text-center">
              <p className="text-comqute-muted text-sm mb-2">
                Test your GPU's performance and compare with others in the network
              </p>
              {selectedDevice ? (
                <p className="text-xs text-cyan-400 font-mono">{selectedDevice.name}</p>
              ) : (
                <p className="text-xs text-status-error">No GPU detected</p>
              )}
            </div>
            <Button
              onClick={handleRunBenchmark}
              disabled={!canRunBenchmark}
              size="lg"
              className="min-w-[180px]"
              data-testid="run-benchmark-btn"
            >
              <svg
                className="w-5 h-5 mr-2"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <polygon points="5 3 19 12 5 21 5 3" />
              </svg>
              Run Benchmark
            </Button>
          </div>
        )}

        {/* Running State - honest indeterminate indicator.
            The backend benchmark exposes no real per-phase progress, so we show a
            spinner + indeterminate bar + elapsed timer rather than a fabricated
            percentage that would misrepresent state on slow/fast GPUs. */}
        {isRunning && (
          <div className="flex-1 flex flex-col items-center justify-center gap-4">
            <svg
              className="w-10 h-10 text-hive-yellow animate-spin"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" opacity="0.2" />
              <path
                d="M21 12a9 9 0 0 0-9-9"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>

            <div className="text-center">
              <p className="text-white font-medium">Benchmarking…</p>
              <p className="text-comqute-muted text-sm mt-1">
                Running on your GPU — this can take a few minutes.
              </p>
              <p
                className="text-cyan-400 text-xs font-mono mt-1 tabular-nums"
                data-testid="benchmark-elapsed"
              >
                Elapsed {formatElapsed(elapsedSeconds)}
              </p>
            </div>

            {/* Indeterminate progress track — pulsing full-width fill makes no
                percentage claim (the backend reports no real progress). */}
            <div
              className="w-full max-w-[260px] h-2 bg-hive-dark rounded-full overflow-hidden relative"
              role="progressbar"
              aria-label="Benchmarking in progress"
              aria-busy="true"
              data-testid="benchmark-progress-indeterminate"
            >
              <div className="absolute inset-0 bg-hive-yellow/70 rounded-full animate-pulse" />
            </div>
          </div>
        )}

        {/* Error State */}
        {progress.phase === 'error' && error && (
          <div className="flex-1 flex flex-col items-center justify-center gap-4">
            <div className="text-center">
              <svg
                className="w-12 h-12 text-status-error mx-auto mb-2"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="12" cy="12" r="10" />
                <line x1="15" y1="9" x2="9" y2="15" />
                <line x1="9" y1="9" x2="15" y2="15" />
              </svg>
              <p className="text-status-error font-medium">Benchmark Failed</p>
              <p className="text-comqute-muted text-sm mt-1">{error}</p>
            </div>
            <Button onClick={handleReset} variant="secondary" data-testid="benchmark-retry-btn">
              Try Again
            </Button>
          </div>
        )}

        {/* Results State */}
        {showResults && (
          <div className="flex-1 flex flex-col gap-3">
            {/* Score and Percentile */}
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-hive-dark rounded-lg p-3 text-center">
                <p className="text-comqute-muted text-xs uppercase tracking-wider">Score</p>
                <p
                  className="text-2xl font-bold text-hive-yellow tabular-nums"
                  data-testid="benchmark-score"
                >
                  {currentResult.score.toLocaleString()}
                </p>
              </div>
              <div className="bg-hive-dark rounded-lg p-3 text-center">
                <p className="text-comqute-muted text-xs uppercase tracking-wider">Network Rank</p>
                <p className="text-2xl font-bold text-cyan-400" data-testid="benchmark-percentile">
                  Top {100 - currentResult.percentile}%
                </p>
              </div>
            </div>

            {/* Resolution Results */}
            <div className="bg-hive-dark rounded-lg p-3">
              <p className="text-comqute-muted text-xs uppercase tracking-wider mb-2">
                Images/Hour by Resolution
              </p>
              <div className="space-y-2">
                {currentResult.resolution_results.map((res) => (
                  <div key={res.resolution} className="flex items-center justify-between text-sm">
                    <span className="text-comqute-muted font-mono">{res.resolution}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-white tabular-nums">
                        {res.images_per_hour.toLocaleString()}
                      </span>
                      <span className="text-comqute-muted text-xs">
                        ({(res.avg_time_ms / 1000).toFixed(1)}s avg)
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Thermal & Efficiency */}
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-comqute-muted">Avg Temp</span>
                <span
                  className={cn(
                    'tabular-nums',
                    currentResult.avg_temperature_celsius > 80
                      ? 'text-status-error'
                      : currentResult.avg_temperature_celsius > 70
                        ? 'text-status-paused'
                        : 'text-white'
                  )}
                  data-testid="benchmark-avg-temp"
                >
                  {currentResult.avg_temperature_celsius}°C
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-comqute-muted">Max Temp</span>
                <span
                  className={cn(
                    'tabular-nums',
                    currentResult.max_temperature_celsius > 85
                      ? 'text-status-error'
                      : currentResult.max_temperature_celsius > 75
                        ? 'text-status-paused'
                        : 'text-white'
                  )}
                  data-testid="benchmark-max-temp"
                >
                  {currentResult.max_temperature_celsius}°C
                </span>
              </div>
            </div>

            {/* Thermal Throttling Warning */}
            {currentResult.thermal_throttling_detected && (
              <div
                className="bg-status-error/10 border border-status-error/30 rounded-lg p-2 flex items-center gap-2"
                data-testid="thermal-throttling-warning"
              >
                <svg
                  className="w-4 h-4 text-status-error flex-shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                  <line x1="12" y1="9" x2="12" y2="13" />
                  <line x1="12" y1="17" x2="12.01" y2="17" />
                </svg>
                <span className="text-status-error text-xs">
                  Thermal throttling detected! Performance reduced.
                </span>
              </div>
            )}

            {/* Estimated Earnings */}
            <div className="bg-hive-dark rounded-lg p-3 flex items-center justify-between">
              <span className="text-comqute-muted text-sm">Est. Monthly Earnings</span>
              <span
                className="text-status-earning font-bold tabular-nums"
                data-testid="benchmark-est-earnings"
              >
                ${(currentResult.estimated_monthly_earnings_cents / 100).toFixed(2)}
              </span>
            </div>

            {/* Benchmark History */}
            <BenchmarkHistory history={history} onClear={clearHistory} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

interface BenchmarkHistoryProps {
  history: DetailedBenchmarkResult[];
  onClear: () => void;
}

/** Number of past runs to surface in the history list. */
const HISTORY_LIST_LIMIT = 5;

function formatHistoryDate(timestamp: number): string {
  // Backend timestamps are seconds; tolerate ms just in case.
  const ms = timestamp < 1e12 ? timestamp * 1000 : timestamp;
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/**
 * Compact view of recent benchmark runs so workers can spot score trends and
 * regressions (e.g. thermal degradation, a bad driver update). Reads straight
 * from the persisted benchmark-store history — no fabricated data.
 */
function BenchmarkHistory({ history, onClear }: BenchmarkHistoryProps) {
  // history[0] is the most recent run (newest-first, see runBenchmark).
  const recent = history.slice(0, HISTORY_LIST_LIMIT);
  // Sparkline reads left→right as oldest→newest.
  const sparklineData = [...recent].reverse().map((entry) => entry.score);
  const hasTrend = recent.length > 1;

  return (
    <div className="bg-hive-dark rounded-lg p-3" data-testid="benchmark-history">
      <div className="flex items-center justify-between mb-2">
        <p className="text-comqute-muted text-xs uppercase tracking-wider">Benchmark History</p>
        {history.length > 0 && (
          <button
            onClick={onClear}
            className="text-xs text-comqute-muted hover:text-white transition-colors"
            data-testid="benchmark-history-clear"
          >
            Clear
          </button>
        )}
      </div>

      {recent.length === 0 ? (
        <p className="text-comqute-muted text-xs py-2" data-testid="benchmark-history-empty">
          No benchmark history yet — run a benchmark.
        </p>
      ) : (
        <>
          {hasTrend && (
            <div className="flex justify-end mb-1">
              <Sparkline
                data={sparklineData}
                width={140}
                height={28}
                variant="default"
                showCurrentDot
                testId="benchmark-history-sparkline"
              />
            </div>
          )}
          <ul className="space-y-1.5">
            {recent.map((entry, idx) => {
              // Compare against the run immediately before it (next in newest-first list).
              const previous = recent[idx + 1];
              const delta = previous ? entry.score - previous.score : null;
              return (
                <li
                  key={`${entry.timestamp}-${idx}`}
                  className="flex items-center justify-between text-sm"
                  data-testid="benchmark-history-row"
                >
                  <span className="text-comqute-muted text-xs tabular-nums">
                    {formatHistoryDate(entry.timestamp)}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-white tabular-nums">
                      {entry.score.toLocaleString()}
                    </span>
                    {delta !== null && delta !== 0 && (
                      <span
                        className={cn(
                          'text-xs tabular-nums flex items-center gap-0.5',
                          delta > 0 ? 'text-status-earning' : 'text-status-error'
                        )}
                        data-testid="benchmark-history-delta"
                        title={`${delta > 0 ? '+' : ''}${delta} vs previous run`}
                      >
                        <span aria-hidden="true">{delta > 0 ? '▲' : '▼'}</span>
                        {delta > 0 ? '+' : ''}
                        {delta.toLocaleString()}
                      </span>
                    )}
                    {delta === 0 && (
                      <span
                        className="text-xs text-comqute-muted"
                        data-testid="benchmark-history-delta"
                      >
                        ±0
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
