/**
 * Job Queue Visibility & Priority Settings Types
 * Provides real-time queue visibility, priority settings, and work modes
 */

/**
 * Work mode for the worker - determines job acceptance strategy
 */
export type WorkModeType = 'turbo' | 'selective' | 'balanced';

/**
 * Job status in the queue
 */
export type QueuedJobStatus =
  | 'waiting'
  | 'assigned'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'cancelled';

/**
 * Priority level for job preferences
 */
export type JobPriority = 'low' | 'normal' | 'high' | 'premium';

/**
 * A queued job in the network queue
 */
export interface QueuedJob {
  /** Unique job ID */
  jobId: string;
  /** Model ID for this job */
  modelId: string;
  /** Model display name */
  modelName: string;
  /** Job status */
  status: QueuedJobStatus;
  /** Estimated credit reward */
  creditReward: number;
  /** Job priority level */
  priority: JobPriority;
  /** Position in queue (1 = next) */
  queuePosition: number | null;
  /** Timestamp when job was received */
  receivedAt: number;
  /** Estimated time to assignment (seconds) */
  estimatedWaitSeconds: number | null;
  /** Developer/requester public key */
  developerPublicKey: string;
}

/**
 * Queue statistics for visibility
 */
export interface QueueStats {
  /** Total jobs waiting in the network queue */
  totalQueueLength: number;
  /** Jobs targeting models this worker supports */
  relevantQueueLength: number;
  /** Average wait time in seconds */
  avgWaitTimeSeconds: number;
  /** Jobs per hour being processed */
  jobsPerHour: number;
  /** Current queue depth (jobs/workers ratio) */
  queueDepth: number;
  /** Active workers on the network */
  activeWorkers: number;
  /** Worker's current position/rank */
  workerQueuePosition: number | null;
  /** Estimated time until next job assignment (seconds) */
  estimatedTimeToNextJob: number | null;
}

/**
 * Queue breakdown by model
 */
export interface ModelQueueInfo {
  /** Model ID */
  modelId: string;
  /** Model display name */
  modelName: string;
  /** Jobs in queue for this model */
  queueLength: number;
  /** Average reward for jobs of this model */
  avgRewardCents: number;
  /** Average wait time in seconds */
  avgWaitTimeSeconds: number;
  /** Whether this worker has this model enabled */
  isEnabled: boolean;
  /** Worker's queue position for this model */
  workerPosition: number | null;
}

/**
 * Pricing floor configuration for job filtering
 */
export interface PricingFloor {
  /** Minimum credits to accept a job */
  minCreditReward: number;
  /** Per-model minimum overrides */
  modelMinimums: Record<string, number>;
  /** Whether to reject jobs below floor */
  rejectBelowFloor: boolean;
}

/**
 * Model preference configuration
 */
export interface ModelPreference {
  /** Model ID */
  modelId: string;
  /** Model name */
  modelName: string;
  /** Whether this model is enabled for jobs */
  enabled: boolean;
  /** Priority weight (higher = prefer this model) */
  priorityWeight: number;
  /** Custom minimum reward for this model */
  minReward: number | null;
}

/**
 * Work mode configuration
 */
export interface WorkModeConfig {
  /** Current work mode */
  mode: WorkModeType;
  /** Turbo mode settings */
  turbo: {
    /** Accept jobs at any price when GPU idle */
    acceptAnyPrice: boolean;
    /** Minimum idle time before turbo kicks in (seconds) */
    idleThresholdSeconds: number;
    /** Maximum discount from base rate (percentage) */
    maxDiscountPercent: number;
  };
  /** Selective mode settings */
  selective: {
    /** Only accept premium jobs */
    premiumOnly: boolean;
    /** Minimum queue depth before accepting normal jobs */
    minQueueDepthForNormal: number;
    /** Wait for high-value jobs */
    waitForHighValue: boolean;
  };
  /** Balanced mode settings (default) */
  balanced: {
    /** Target utilization percentage */
    targetUtilization: number;
    /** Auto-adjust pricing based on demand */
    autoAdjustPricing: boolean;
  };
}

/**
 * Worker priority settings
 */
export interface WorkerPrioritySettings {
  /** Pricing floor configuration */
  pricingFloor: PricingFloor;
  /** Model preferences */
  modelPreferences: ModelPreference[];
  /** Work mode configuration */
  workMode: WorkModeConfig;
  /** Last updated timestamp */
  lastUpdatedAt: number;
}

/**
 * Job queue panel state
 */
export interface JobQueueState {
  /** Current queue statistics */
  queueStats: QueueStats | null;
  /** Queue breakdown by model */
  modelQueues: ModelQueueInfo[];
  /** Recent/upcoming jobs visible to this worker */
  visibleJobs: QueuedJob[];
  /** Worker's priority settings */
  prioritySettings: WorkerPrioritySettings | null;
  /** Loading state */
  isLoading: boolean;
  /** Error message */
  error: string | null;
  /** Last refresh timestamp */
  lastRefreshedAt: number | null;
}

/**
 * Event emitted when queue stats update
 */
export interface QueueUpdateEvent {
  queueStats: QueueStats;
  modelQueues: ModelQueueInfo[];
  timestamp: number;
}

/**
 * Event emitted when a job becomes available
 */
export interface JobAvailableEvent {
  job: QueuedJob;
  isHighValue: boolean;
  matchesPreferences: boolean;
}

/**
 * Event emitted when work mode changes
 */
export interface WorkModeChangeEvent {
  previousMode: WorkModeType;
  newMode: WorkModeType;
  timestamp: number;
}
