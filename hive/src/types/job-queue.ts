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
 * StatusDot variant used to render a priority dot.
 * Mirrors `StatusDotVariant` in `@/components/ui/StatusDot` (kept as a local
 * literal union so this types module has no component dependency).
 */
export type PriorityDotVariant = 'cyan' | 'amber' | 'green' | 'red' | 'purple' | 'gray';

/**
 * Canonical visual style for a job priority — the single source of truth used
 * by every job component (queue panel dot, card header, badges). Previously
 * three separate maps (`getPriorityDotColor`, `getPriorityColor`,
 * `getPriorityBadgeStyle`) disagreed (e.g. "high" was a cyan dot but yellow
 * text). All literal class strings are written in full so Tailwind v4's JIT
 * picks them up.
 */
export interface PriorityStyle {
  /** StatusDot variant for the priority indicator dot */
  dot: PriorityDotVariant;
  /** Text color class for inline priority labels */
  text: string;
  /** Combined bg/border/text classes for a pill/badge */
  badge: string;
}

/**
 * One palette per priority. "high" is standardized to the amber/yellow family
 * across dot + text + badge so a given priority always reads the same.
 */
export const PRIORITY_STYLE: Record<JobPriority, PriorityStyle> = {
  premium: {
    dot: 'purple',
    text: 'text-purple-400',
    badge: 'bg-purple-900/30 border-purple-500/50 text-purple-300',
  },
  high: {
    dot: 'amber',
    text: 'text-yellow-400',
    badge: 'bg-yellow-900/30 border-yellow-500/50 text-yellow-300',
  },
  normal: {
    dot: 'gray',
    text: 'text-gray-300',
    badge: 'bg-gray-900/30 border-gray-500/50 text-gray-300',
  },
  low: {
    dot: 'gray',
    text: 'text-gray-500',
    badge: 'bg-gray-900/30 border-gray-600/50 text-gray-400',
  },
};

/** Fallback style for unknown/unrecognized priority strings. */
const FALLBACK_PRIORITY_STYLE: PriorityStyle = {
  dot: 'gray',
  text: 'text-gray-400',
  badge: 'bg-gray-900/30 border-gray-500/50 text-gray-300',
};

/** Resolve a (possibly untyped) priority string to its canonical style. */
export function getPriorityStyle(priority: string): PriorityStyle {
  return PRIORITY_STYLE[priority as JobPriority] ?? FALLBACK_PRIORITY_STYLE;
}

/** StatusDot variant for a priority. */
export function getPriorityDotVariant(priority: string): PriorityDotVariant {
  return getPriorityStyle(priority).dot;
}

/** Text color class for a priority. */
export function getPriorityTextColor(priority: string): string {
  return getPriorityStyle(priority).text;
}

/** Combined badge classes for a priority. */
export function getPriorityBadgeStyle(priority: string): string {
  return getPriorityStyle(priority).badge;
}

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
