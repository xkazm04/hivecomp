// Benchmark types matching Rust backend

export interface ResolutionBenchmark {
  resolution: string;
  width: number;
  height: number;
  avg_time_ms: number;
  best_time_ms: number;
  images_per_hour: number;
  test_runs: number;
}

export interface DetailedBenchmarkResult {
  gpu_id: string;
  gpu_name: string;
  score: number;
  percentile: number;
  percentile_by_model: number;
  resolution_results: ResolutionBenchmark[];
  thermal_throttling_detected: boolean;
  avg_temperature_celsius: number;
  max_temperature_celsius: number;
  power_efficiency_score: number;
  estimated_images_per_hour: number;
  estimated_monthly_earnings_cents: number;
  timestamp: number;
}

export type OptimizationCategory = 'driver' | 'power' | 'thermal' | 'settings' | 'hardware';
export type TipSeverity = 'info' | 'warning' | 'critical';

export interface OptimizationTip {
  id: string;
  category: OptimizationCategory;
  severity: TipSeverity;
  title: string;
  description: string;
  estimated_improvement_percent: number | null;
  action_url: string | null;
  is_addressed: boolean;
}

export interface ScoreBucket {
  min_score: number;
  max_score: number;
  count: number;
  is_user_bucket: boolean;
}

export interface NetworkBenchmarkComparison {
  your_score: number;
  your_percentile: number;
  model_average_score: number;
  similar_gpus_count: number;
  top_10_percent_threshold: number;
  model_median_score: number;
  score_distribution: ScoreBucket[];
}

export type BenchmarkPhase =
  | 'idle'
  | 'preparing'
  | 'testing_512'
  | 'testing_768'
  | 'testing_1024'
  | 'analyzing'
  | 'complete'
  | 'error';

export interface BenchmarkProgress {
  phase: BenchmarkPhase;
  progress: number; // 0-100
  message: string;
  currentResolution?: string;
}
