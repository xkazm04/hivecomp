import { create } from 'zustand';
import { invoke } from '@/lib/tauri';
import type {
  DetailedBenchmarkResult,
  OptimizationTip,
  NetworkBenchmarkComparison,
  BenchmarkProgress,
  ResolutionBenchmark,
} from '@/types/benchmark';
import { createLogger } from '@/lib/logger';
import { safeWriteJsonArray } from '@/lib/safe-storage';

const logger = createLogger('BenchmarkStore');

// Local storage key for benchmark history
const BENCHMARK_HISTORY_KEY = 'hive_benchmark_history';
const MAX_HISTORY_ENTRIES = 10;

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isResolutionBenchmark(value: unknown): value is ResolutionBenchmark {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.resolution === 'string' &&
    isFiniteNumber(r.width) &&
    isFiniteNumber(r.height) &&
    isFiniteNumber(r.avg_time_ms) &&
    isFiniteNumber(r.best_time_ms) &&
    isFiniteNumber(r.images_per_hour) &&
    isFiniteNumber(r.test_runs)
  );
}

function isDetailedBenchmarkResult(value: unknown): value is DetailedBenchmarkResult {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.gpu_id === 'string' &&
    typeof r.gpu_name === 'string' &&
    isFiniteNumber(r.score) &&
    isFiniteNumber(r.percentile) &&
    isFiniteNumber(r.percentile_by_model) &&
    Array.isArray(r.resolution_results) &&
    r.resolution_results.every(isResolutionBenchmark) &&
    typeof r.thermal_throttling_detected === 'boolean' &&
    isFiniteNumber(r.avg_temperature_celsius) &&
    isFiniteNumber(r.max_temperature_celsius) &&
    isFiniteNumber(r.power_efficiency_score) &&
    isFiniteNumber(r.estimated_images_per_hour) &&
    isFiniteNumber(r.estimated_monthly_earnings_cents) &&
    isFiniteNumber(r.timestamp)
  );
}

let invalidHistoryWarned = false;

interface BenchmarkState {
  // Benchmark execution state
  isRunning: boolean;
  progress: BenchmarkProgress;
  currentResult: DetailedBenchmarkResult | null;
  error: string | null;

  // Optimization tips
  tips: OptimizationTip[];
  isLoadingTips: boolean;

  // Network comparison
  networkComparison: NetworkBenchmarkComparison | null;
  isLoadingComparison: boolean;

  // History
  history: DetailedBenchmarkResult[];

  // Actions
  runBenchmark: (gpuId: string) => Promise<void>;
  loadOptimizationTips: (gpuId: string) => Promise<void>;
  loadNetworkComparison: (gpuId: string, score: number) => Promise<void>;
  loadHistory: () => void;
  clearHistory: () => void;
  dismissTip: (tipId: string) => void;
  reset: () => void;
}

const initialProgress: BenchmarkProgress = {
  phase: 'idle',
  progress: 0,
  message: 'Ready to benchmark',
};

export const useBenchmarkStore = create<BenchmarkState>((set, get) => ({
  // Initial state
  isRunning: false,
  progress: initialProgress,
  currentResult: null,
  error: null,
  tips: [],
  isLoadingTips: false,
  networkComparison: null,
  isLoadingComparison: false,
  history: [],

  runBenchmark: async (gpuId: string) => {
    const state = get();
    if (state.isRunning) return;

    set({
      isRunning: true,
      error: null,
      currentResult: null,
      // progress < 0 signals an indeterminate state: the backend
      // `run_performance_benchmark` invoke is a single awaited call that emits no
      // per-phase events, so we cannot honestly report a real percentage. The UI
      // renders an indeterminate "Benchmarking…" indicator + elapsed timer instead.
      progress: { phase: 'preparing', progress: -1, message: 'Preparing benchmark…' },
    });

    try {
      // Run the actual benchmark. There is no real progress channel from the
      // backend, so we no longer fabricate a determinate progress bar on a fixed
      // timer (which misrepresented state — parking at 90% on slow GPUs and
      // lagging on fast ones). The phase stays a single honest indeterminate
      // "running" state until the real result returns.
      const result = await invoke<DetailedBenchmarkResult>('run_performance_benchmark', {
        gpuId,
      });

      // Save to history
      const history = get().history;
      const newHistory = [result, ...history].slice(0, MAX_HISTORY_ENTRIES);
      // Use whatever actually persisted so state never drifts past disk after
      // a quota-driven trim.
      const persisted = safeWriteJsonArray(BENCHMARK_HISTORY_KEY, newHistory) ?? newHistory;

      set({
        currentResult: result,
        history: persisted,
        progress: { phase: 'complete', progress: 100, message: 'Benchmark complete!' },
        isRunning: false,
      });

      // Load optimization tips and network comparison after benchmark
      get().loadOptimizationTips(gpuId);
      get().loadNetworkComparison(gpuId, result.score);

      logger.info('Benchmark completed:', result);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Benchmark failed';
      logger.error('Benchmark failed:', err);
      set({
        error: errorMessage,
        progress: { phase: 'error', progress: 0, message: errorMessage },
        isRunning: false,
      });
    }
  },

  loadOptimizationTips: async (gpuId: string) => {
    set({ isLoadingTips: true });
    try {
      const tips = await invoke<OptimizationTip[]>('get_optimization_tips', { gpuId });
      set({ tips, isLoadingTips: false });
      logger.info('Loaded optimization tips:', tips.length);
    } catch (err) {
      logger.error('Failed to load optimization tips:', err);
      set({ isLoadingTips: false });
    }
  },

  loadNetworkComparison: async (gpuId: string, userScore: number) => {
    set({ isLoadingComparison: true });
    try {
      const comparison = await invoke<NetworkBenchmarkComparison>(
        'get_network_benchmark_comparison',
        { gpuId, userScore }
      );
      set({ networkComparison: comparison, isLoadingComparison: false });
      logger.info('Loaded network comparison:', comparison);
    } catch (err) {
      logger.error('Failed to load network comparison:', err);
      set({ isLoadingComparison: false });
    }
  },

  loadHistory: () => {
    try {
      const stored = localStorage.getItem(BENCHMARK_HISTORY_KEY);
      if (!stored) return;

      const parsed: unknown = JSON.parse(stored);
      if (!Array.isArray(parsed)) {
        if (!invalidHistoryWarned) {
          logger.warn('Discarding benchmark history: stored value is not an array');
          invalidHistoryWarned = true;
        }
        localStorage.removeItem(BENCHMARK_HISTORY_KEY);
        return;
      }

      // Cap before per-item validation to bound work on a tampered/huge payload.
      const capped = parsed.slice(0, MAX_HISTORY_ENTRIES);
      const valid = capped.filter(isDetailedBenchmarkResult);

      if (valid.length !== capped.length || parsed.length > MAX_HISTORY_ENTRIES) {
        if (!invalidHistoryWarned) {
          logger.warn(
            `Benchmark history schema mismatch: discarding ${
              parsed.length - valid.length
            } of ${parsed.length} entries`
          );
          invalidHistoryWarned = true;
        }
        // Persist the cleaned-up list so subsequent loads are fast and clean.
        if (valid.length === 0) {
          localStorage.removeItem(BENCHMARK_HISTORY_KEY);
        } else {
          safeWriteJsonArray(BENCHMARK_HISTORY_KEY, valid);
        }
      }

      set({ history: valid });
      logger.info('Loaded benchmark history:', valid.length);
    } catch (err) {
      logger.error('Failed to load benchmark history:', err);
      // Corrupt JSON — clear it so we don't fail every load.
      try {
        localStorage.removeItem(BENCHMARK_HISTORY_KEY);
      } catch {
        // ignore
      }
    }
  },

  clearHistory: () => {
    localStorage.removeItem(BENCHMARK_HISTORY_KEY);
    set({ history: [] });
  },

  dismissTip: (tipId: string) => {
    const tips = get().tips.map((tip) => (tip.id === tipId ? { ...tip, is_addressed: true } : tip));
    set({ tips });
  },

  reset: () => {
    set({
      isRunning: false,
      progress: initialProgress,
      currentResult: null,
      error: null,
      networkComparison: null,
    });
  },
}));

// Selectors
export function getBenchmarkPercentile(state: BenchmarkState): number {
  return state.currentResult?.percentile ?? 0;
}

export function getUnaddressedTipsCount(state: BenchmarkState): number {
  return state.tips.filter((tip) => !tip.is_addressed).length;
}

export function getCriticalTips(state: BenchmarkState): OptimizationTip[] {
  return state.tips.filter((tip) => tip.severity === 'critical' && !tip.is_addressed);
}

export function getEstimatedImprovement(state: BenchmarkState): number {
  return state.tips
    .filter((tip) => !tip.is_addressed && tip.estimated_improvement_percent)
    .reduce((sum, tip) => sum + (tip.estimated_improvement_percent ?? 0), 0);
}
