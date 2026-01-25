/**
 * Spot Bidding Domain - Core Type Definitions
 *
 * Implements AWS Spot-instance inspired bidding system where workers can set
 * maximum rates they are willing to accept and get matched with jobs above their threshold.
 */

/**
 * Job type categories for spot bidding
 */
export type JobType =
  | 'image_generation'
  | 'image_upscaling'
  | 'image_inpainting'
  | 'controlnet'
  | 'lora_training'
  | 'img2img'
  | 'txt2img';

/**
 * Bid status indicating current state of a worker's bid
 */
export type BidStatus = 'active' | 'paused' | 'expired' | 'matched';

/**
 * Time period for historical rate data
 */
export type SpotHistoryPeriod = '1h' | '6h' | '24h' | '7d' | '30d';

/**
 * Market condition indicator
 */
export type MarketCondition = 'buyers_market' | 'balanced' | 'sellers_market';

/**
 * Worker's spot bid configuration
 */
export interface SpotBid {
  /** Unique bid ID */
  id: string;
  /** Worker ID */
  workerId: string;
  /** Minimum rate worker will accept (cents per image) */
  minRateCents: number;
  /** Maximum rate worker is targeting (cents per image) */
  maxRateCents: number;
  /** Job types this bid applies to (empty = all types) */
  jobTypes: JobType[];
  /** Whether the bid is currently active */
  status: BidStatus;
  /** When the bid was created */
  createdAt: number;
  /** When the bid was last updated */
  updatedAt: number;
  /** Optional expiration timestamp */
  expiresAt: number | null;
  /** Number of jobs matched at this bid */
  jobsMatched: number;
  /** Total earnings from matched jobs (cents) */
  totalEarningsCents: number;
}

/**
 * Historical spot rate data point
 */
export interface SpotRateHistoryPoint {
  /** Timestamp */
  timestamp: number;
  /** Average rate for this time period (cents) */
  avgRateCents: number;
  /** Minimum rate observed (cents) */
  minRateCents: number;
  /** Maximum rate observed (cents) */
  maxRateCents: number;
  /** 25th percentile rate (cents) */
  p25RateCents: number;
  /** 75th percentile rate (cents) */
  p75RateCents: number;
  /** Number of jobs during this period */
  jobCount: number;
  /** Number of active workers */
  activeWorkers: number;
}

/**
 * Spot rate history for a specific job type
 */
export interface SpotRateHistory {
  /** Job type this history is for */
  jobType: JobType;
  /** Time period of this data */
  period: SpotHistoryPeriod;
  /** Historical data points */
  dataPoints: SpotRateHistoryPoint[];
  /** Current average rate (cents) */
  currentAvgRateCents: number;
  /** Rate trend (positive = increasing, negative = decreasing) */
  trendPercent: number;
  /** Market condition indicator */
  marketCondition: MarketCondition;
}

/**
 * Bid assistant suggestion
 */
export interface BidSuggestion {
  /** Suggested minimum bid rate (cents) */
  suggestedMinRateCents: number;
  /** Suggested maximum bid rate (cents) */
  suggestedMaxRateCents: number;
  /** Confidence level (0-1) */
  confidence: number;
  /** Expected job match rate (0-100%) */
  expectedMatchRatePercent: number;
  /** Estimated daily earnings (cents) */
  estimatedDailyEarningsCents: number;
  /** Reasons for this suggestion */
  reasons: string[];
  /** Risk level of this bid */
  riskLevel: 'low' | 'medium' | 'high';
  /** Alternative suggestions */
  alternatives: BidAlternative[];
}

/**
 * Alternative bid suggestion
 */
export interface BidAlternative {
  /** Label for this alternative */
  label: string;
  /** Description of trade-offs */
  description: string;
  /** Suggested rate (cents) */
  rateCents: number;
  /** Expected match rate (0-100%) */
  expectedMatchRatePercent: number;
}

/**
 * Current spot market statistics
 */
export interface SpotMarketStats {
  /** Current clearing price (cents) - the rate at which supply meets demand */
  clearingPriceCents: number;
  /** Average bid price across all active workers (cents) */
  avgBidPriceCents: number;
  /** Number of active bids */
  activeBids: number;
  /** Number of pending jobs in queue */
  pendingJobs: number;
  /** Jobs per minute being processed */
  jobsPerMinute: number;
  /** Market condition */
  marketCondition: MarketCondition;
  /** Price volatility index (0-100) */
  volatilityIndex: number;
  /** Optimal bidding window indicator */
  optimalBiddingWindow: boolean;
  /** Time until next expected price change (seconds) */
  nextPriceChangeSeconds: number | null;
}

/**
 * Job match result from spot bidding
 */
export interface SpotJobMatch {
  /** Match ID */
  id: string;
  /** Job ID */
  jobId: string;
  /** Bid ID that matched */
  bidId: string;
  /** Matched rate (cents) */
  matchedRateCents: number;
  /** Job type */
  jobType: JobType;
  /** When the match occurred */
  matchedAt: number;
  /** Whether the job was completed */
  completed: boolean;
  /** Completion time if applicable */
  completedAt: number | null;
}

/**
 * Spot bidding configuration for a worker
 */
export interface SpotBiddingConfig {
  /** Whether spot bidding is enabled */
  enabled: boolean;
  /** Current active bid */
  activeBid: SpotBid | null;
  /** Auto-adjust bid based on market conditions */
  autoAdjust: boolean;
  /** Minimum rate floor (never bid below this) */
  rateFloorCents: number;
  /** Maximum rate ceiling (never bid above this) */
  rateCeilingCents: number;
  /** Preferred job types (empty = all) */
  preferredJobTypes: JobType[];
  /** Auto-pause when GPU temperature exceeds threshold */
  autoPauseOnThermal: boolean;
  /** Thermal threshold for auto-pause (celsius) */
  thermalThresholdCelsius: number;
}

/**
 * Spot bid update request
 */
export interface UpdateSpotBidRequest {
  /** Minimum rate (cents) */
  minRateCents?: number;
  /** Maximum rate (cents) */
  maxRateCents?: number;
  /** Job types to bid on */
  jobTypes?: JobType[];
  /** Expiration timestamp */
  expiresAt?: number | null;
}

/**
 * Spot bidding analytics
 */
export interface SpotBiddingAnalytics {
  /** Total jobs matched via spot bidding */
  totalJobsMatched: number;
  /** Total earnings from spot bidding (cents) */
  totalEarningsCents: number;
  /** Average match rate (cents) */
  avgMatchRateCents: number;
  /** Best rate achieved (cents) */
  bestRateCents: number;
  /** Win rate (% of bids that resulted in jobs) */
  winRatePercent: number;
  /** Average time to match (seconds) */
  avgTimeToMatchSeconds: number;
  /** Earnings by job type */
  earningsByJobType: Record<JobType, number>;
  /** Jobs by job type */
  jobsByJobType: Record<JobType, number>;
  /** Hourly performance breakdown */
  hourlyPerformance: HourlyPerformance[];
}

/**
 * Hourly performance data
 */
export interface HourlyPerformance {
  /** Hour (0-23) */
  hour: number;
  /** Day of week (0-6, 0=Sunday) */
  dayOfWeek: number;
  /** Average rate achieved (cents) */
  avgRateCents: number;
  /** Number of jobs */
  jobCount: number;
  /** Total earnings (cents) */
  earningsCents: number;
}
