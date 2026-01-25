/**
 * Pricing Domain - Core Type Definitions
 *
 * Implements real-time pricing with reputation multipliers, surge pricing, and predictions.
 */

/**
 * Demand level indicating current network load
 */
export type DemandLevel = 'low' | 'medium' | 'high' | 'surge';

/**
 * Time period for surge pricing
 */
export type TimePeriod = 'peak' | 'off_peak' | 'weekend' | 'weekday';

/**
 * Pricing tier based on worker rating (affects pricing multipliers)
 *
 * Note: This is different from WorkerReputationTier in reputation/types.ts
 * which has more tiers and controls feature access.
 * PricingTier is a simplified tier system for pricing calculations only.
 */
export type PricingTier = 'standard' | 'trusted' | 'premium' | 'elite';

/**
 * @deprecated Use PricingTier instead. This alias will be removed in a future version.
 */
export type ReputationTier = PricingTier;

/**
 * Current pricing factors affecting rate calculation
 */
export interface PricingFactors {
  /** Base rate per image in cents */
  baseRateCents: number;
  /** Current demand multiplier (1.0 = normal) */
  demandMultiplier: number;
  /** Reputation multiplier based on rating */
  reputationMultiplier: number;
  /** Model popularity multiplier */
  modelMultiplier: number;
  /** Time-based multiplier (surge pricing) */
  timeMultiplier: number;
  /** Queue length multiplier */
  queueMultiplier: number;
}

/**
 * Surge pricing configuration
 */
export interface SurgePricingConfig {
  /** Whether surge pricing is active */
  isActive: boolean;
  /** Current surge multiplier */
  multiplier: number;
  /** When surge started (Unix timestamp) */
  startedAt: number | null;
  /** Estimated end time (Unix timestamp) */
  estimatedEndAt: number | null;
  /** Reason for surge */
  reason: string | null;
}

/**
 * Reputation-based pricing tier information
 */
export interface ReputationPricing {
  /** Worker's current reputation score (0-5) */
  score: number;
  /** Pricing tier (affects multiplier) */
  tier: PricingTier;
  /** Multiplier for this tier */
  multiplier: number;
  /** Minimum score for next tier */
  nextTierThreshold: number | null;
  /** Jobs needed to reach next tier */
  jobsToNextTier: number | null;
}

/**
 * Model-specific pricing
 */
export interface ModelPricing {
  /** Model ID */
  modelId: string;
  /** Model name */
  modelName: string;
  /** Base price per image in cents */
  basePriceCents: number;
  /** Current demand multiplier for this model */
  demandMultiplier: number;
  /** Current queue length */
  queueLength: number;
  /** Average wait time in seconds */
  avgWaitTimeSeconds: number;
  /** Popularity rank */
  popularityRank: number;
}

/**
 * Current pricing state for a worker
 */
export interface WorkerPricing {
  /** Worker ID */
  workerId: string;
  /** Current effective rate per image in cents */
  currentRateCents: number;
  /** Base rate before multipliers */
  baseRateCents: number;
  /** All pricing factors */
  factors: PricingFactors;
  /** Surge pricing info */
  surge: SurgePricingConfig;
  /** Reputation pricing info */
  reputation: ReputationPricing;
  /** Model-specific pricing */
  modelPricing: ModelPricing[];
  /** Last updated timestamp */
  lastUpdatedAt: number;
}

/**
 * Network-wide pricing statistics
 */
export interface NetworkPricingStats {
  /** Average rate across all workers in cents */
  avgRateCents: number;
  /** Minimum rate in cents */
  minRateCents: number;
  /** Maximum rate in cents */
  maxRateCents: number;
  /** Current demand level */
  demandLevel: DemandLevel;
  /** Total jobs in queue */
  totalQueueLength: number;
  /** Active workers count */
  activeWorkers: number;
  /** Workers earning premium rates */
  premiumWorkers: number;
}

/**
 * Price prediction for a future time
 */
export interface PricePrediction {
  /** Predicted timestamp */
  timestamp: number;
  /** Predicted rate in cents */
  predictedRateCents: number;
  /** Lower bound of confidence interval */
  lowBoundCents: number;
  /** Upper bound of confidence interval */
  highBoundCents: number;
  /** Confidence level (0-1) */
  confidence: number;
  /** Predicted demand level */
  demandLevel: DemandLevel;
  /** Factors influencing prediction */
  influencingFactors: string[];
}

/**
 * Hourly pricing forecast
 */
export interface HourlyForecast {
  /** Hour (0-23) */
  hour: number;
  /** Day of week (0=Sunday) */
  dayOfWeek: number;
  /** Average predicted rate in cents */
  avgRateCents: number;
  /** Expected demand level */
  demandLevel: DemandLevel;
  /** Historical accuracy (0-1) */
  historicalAccuracy: number;
}

/**
 * Pricing alert for workers
 */
export interface PricingAlert {
  /** Alert ID */
  id: string;
  /** Alert type */
  type: 'surge_start' | 'surge_end' | 'high_demand' | 'tier_upgrade' | 'optimal_time';
  /** Alert message */
  message: string;
  /** Alert priority */
  priority: 'low' | 'medium' | 'high';
  /** When alert was created */
  createdAt: number;
  /** Whether alert has been read */
  isRead: boolean;
  /** Associated data */
  data?: Record<string, unknown>;
}

/**
 * Developer budget estimation request
 */
export interface BudgetEstimationRequest {
  /** Target model ID */
  modelId: string;
  /** Number of images to generate */
  imageCount: number;
  /** Desired time window (hours) */
  timeWindowHours: number;
  /** Priority level */
  priority: 'low' | 'normal' | 'high';
  /** Maximum budget in cents */
  maxBudgetCents?: number;
}

/**
 * Developer budget estimation response
 */
export interface BudgetEstimation {
  /** Model ID */
  modelId: string;
  /** Number of images */
  imageCount: number;
  /** Estimated total cost in cents */
  estimatedCostCents: number;
  /** Lower bound estimate in cents */
  lowEstimateCents: number;
  /** Upper bound estimate in cents */
  highEstimateCents: number;
  /** Estimated completion time in seconds */
  estimatedTimeSeconds: number;
  /** Current average rate per image in cents */
  currentRateCents: number;
  /** Best time to submit for lower cost */
  optimalSubmitTime: number | null;
  /** Potential savings if waiting for optimal time */
  potentialSavingsCents: number;
  /** Available workers for this model */
  availableWorkers: number;
  /** Current queue length */
  queueLength: number;
}

/**
 * Pricing history entry
 */
export interface PricingHistoryEntry {
  /** Timestamp */
  timestamp: number;
  /** Rate in cents */
  rateCents: number;
  /** Demand level */
  demandLevel: DemandLevel;
  /** Queue length */
  queueLength: number;
  /** Active workers */
  activeWorkers: number;
}

/**
 * Worker earnings projection
 */
export interface EarningsProjection {
  /** Projection period (hours) */
  periodHours: number;
  /** Projected earnings in cents */
  projectedEarningsCents: number;
  /** Low estimate in cents */
  lowEstimateCents: number;
  /** High estimate in cents */
  highEstimateCents: number;
  /** Expected job count */
  expectedJobCount: number;
  /** Based on current rate */
  currentRateCents: number;
  /** Assumes staying online */
  assumesOnlinePercent: number;
}
