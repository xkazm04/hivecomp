/**
 * Unified activity type system for tracking worker events.
 * All activity-related types should be defined here.
 */

/**
 * All possible activity types in the system.
 * Using snake_case for consistency with existing component usage.
 */
export type ActivityType =
  | 'job_completed'
  | 'job_started'
  | 'job_failed'
  | 'model_downloaded'
  | 'status_change'
  | 'worker_paused'
  | 'worker_resumed'
  | 'network_connected'
  | 'network_disconnected';

/**
 * Details for job-related activities.
 */
export interface JobActivityDetails {
  jobId?: string;
  imageSize?: string;
  model?: string;
  duration?: number;
  earnings?: number;
  error?: string;
}

/**
 * Details for model-related activities.
 */
export interface ModelActivityDetails {
  modelId?: string;
  modelName?: string;
}

/**
 * Details for worker status activities.
 */
export interface WorkerActivityDetails {
  reason?: string;
}

/**
 * Union of all possible activity detail types.
 */
export type ActivityDetails = JobActivityDetails | ModelActivityDetails | WorkerActivityDetails;

/**
 * Main activity item type used throughout the application.
 * This is the single source of truth for activity events.
 */
export interface ActivityItem {
  /** Unique identifier for the activity */
  id: string;
  /** Unix timestamp in milliseconds */
  timestamp: number;
  /**
   * Monotonic per-store sequence number, used as a tiebreaker when two
   * activities share a timestamp so render order stays deterministic.
   */
  seq: number;
  /** Type of activity */
  type: ActivityType;
  /** Human-readable message describing the activity */
  message: string;
  /** Optional additional details about the activity */
  details?: ActivityDetails;
}

/**
 * Type for creating a new activity (without auto-generated fields).
 */
export type NewActivityItem = Omit<ActivityItem, 'id' | 'timestamp' | 'seq'>;

/**
 * Helper type for activity creation with specific type.
 */
export interface TypedActivityCreate<
  T extends ActivityType,
  D extends ActivityDetails = ActivityDetails,
> {
  type: T;
  message: string;
  details?: D;
}

/**
 * Specific activity creation types for type-safe activity creation.
 */
export type JobCompletedActivity = TypedActivityCreate<'job_completed', JobActivityDetails>;
export type JobStartedActivity = TypedActivityCreate<'job_started', JobActivityDetails>;
export type JobFailedActivity = TypedActivityCreate<'job_failed', JobActivityDetails>;
export type ModelDownloadedActivity = TypedActivityCreate<'model_downloaded', ModelActivityDetails>;
export type StatusChangeActivity = TypedActivityCreate<'status_change', WorkerActivityDetails>;
export type WorkerPausedActivity = TypedActivityCreate<'worker_paused', WorkerActivityDetails>;
export type WorkerResumedActivity = TypedActivityCreate<'worker_resumed'>;
export type NetworkConnectedActivity = TypedActivityCreate<'network_connected'>;
export type NetworkDisconnectedActivity = TypedActivityCreate<'network_disconnected'>;
