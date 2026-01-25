import { create } from 'zustand';
import { invoke } from '@/lib/tauri';
import type {
  DetailedBenchmarkResult,
  OptimizationTip,
  NetworkBenchmarkComparison,
  BenchmarkProgress,
} from '@/types/benchmark';
import { createLogger } from '@/lib/logger';

const logger = createLogger('BenchmarkStore');

// Local storage key for benchmark history
const BENCHMARK_HISTORY_KEY = 'hive_benchmark_history';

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
      progress: { phase: 'preparing', progress: 5, message: 'Preparing benchmark...' },
    });

    try {
      // Simulate progress updates during benchmark
      const progressSteps: BenchmarkProgress[] = [
        { phase: 'preparing', progress: 10, message: 'Initializing GPU...' },
        {
          phase: 'testing_512',
          progress: 25,
          message: 'Testing 512x512 resolution...',
          currentResolution: '512x512',
        },
        {
          phase: 'testing_768',
          progress: 50,
          message: 'Testing 768x768 resolution...',
          currentResolution: '768x768',
        },
        {
          phase: 'testing_1024',
          progress: 75,
          message: 'Testing 1024x1024 resolution...',
          currentResolution: '1024x1024',
        },
        { phase: 'analyzing', progress: 90, message: 'Analyzing results...' },
      ];

      // Start progress updates
      let stepIndex = 0;
      const progressInterval = setInterval(() => {
        if (stepIndex < progressSteps.length) {
          set({ progress: progressSteps[stepIndex] });
          stepIndex++;
        }
      }, 800);

      // Run the actual benchmark
      const result = await invoke<DetailedBenchmarkResult>('run_performance_benchmark', {
        gpuId,
      });

      clearInterval(progressInterval);

      // Save to history
      const history = get().history;
      const newHistory = [result, ...history].slice(0, 10); // Keep last 10 results
      localStorage.setItem(BENCHMARK_HISTORY_KEY, JSON.stringify(newHistory));

      set({
        currentResult: result,
        history: newHistory,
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
      if (stored) {
        const history = JSON.parse(stored) as DetailedBenchmarkResult[];
        set({ history });
        logger.info('Loaded benchmark history:', history.length);
      }
    } catch (err) {
      logger.error('Failed to load benchmark history:', err);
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
