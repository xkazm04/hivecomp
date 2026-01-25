/** Status of the earnings fetch operation */
export type EarningsFetchStatus =
  | 'success' // Successfully fetched fresh data
  | 'stale' // Network error, showing cached/stale data
  | 'error' // Network error, no cached data available
  | 'no_earnings_yet'; // No earnings yet (zero earnings, successfully fetched)

export interface EarningsStats {
  todayCents: number;
  thisWeekCents: number;
  thisMonthCents: number;
  allTimeCents: number;
  pendingPayoutCents: number;
}

/** Earnings summary from the Tauri backend */
export interface EarningsSummary {
  total_credits: number;
  pending_credits: number;
  available_credits: number;
  session_credits: number;
  total_jobs: number;
  session_jobs: number;
  successful_jobs: number;
  failed_jobs: number;
  fetch_status: EarningsFetchStatus;
  error_message: string | null;
  last_fetched_at: number | null;
}

export interface JobStats {
  jobsToday: number;
  jobsThisWeek: number;
  jobsAllTime: number;
  avgGenerationTimeMs: number;
  successRate: number;
}

export interface UptimeStats {
  activeTimeTodaySeconds: number;
  activeTimeThisWeekSeconds: number;
  reliabilityScore: number;
}

export interface DailyEarning {
  date: string;
  earningsCents: number;
  jobsCompleted: number;
}

export interface EarningsEstimate {
  lowDailyCents: number;
  highDailyCents: number;
  basedOnModel: string;
  networkDemand: 'high' | 'medium' | 'low';
}

/** Profitability insights for user context */
export interface ProfitabilityInsights {
  /** Estimated hourly earnings rate in cents based on recent activity */
  hourlyRateCents: number | null;
  /** Estimated electricity cost per hour in cents */
  electricityCostPerHourCents: number | null;
  /** Net earnings per hour (earnings - electricity) in cents */
  netHourlyRateCents: number | null;
  /** Total active time in seconds used for calculation */
  activeTimeSeconds: number;
  /** Total earnings in cents used for calculation */
  earningsCents: number;
  /** Whether there is enough data to show reliable estimates */
  hasEnoughData: boolean;
}
