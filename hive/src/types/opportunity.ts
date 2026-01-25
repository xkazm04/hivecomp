/**
 * Real-Time Usage Intelligence and Opportunity Alerts Types
 * Transforms workers from passive participants to active opportunists
 */

import type { DemandLevel } from './pricing';

/**
 * Opportunity alert type - what kind of earning opportunity this represents
 */
export type OpportunityType =
  | 'demand_spike' // Model demand spiked significantly
  | 'idle_earning' // GPU is idle but could be earning
  | 'optimal_window' // Upcoming peak earning window
  | 'gaming_pause_suggest' // Gaming detected, suggest scheduling
  | 'model_enable' // Suggest enabling a model for higher rates
  | 'surge_ending' // Surge pricing ending soon
  | 'tier_upgrade' // Close to reputation tier upgrade
  | 'regional_premium'; // Regional pricing premium available

/**
 * Priority level for opportunity alerts
 */
export type OpportunityPriority = 'low' | 'medium' | 'high' | 'urgent';

/**
 * Opportunity alert with actionable information
 */
export interface OpportunityAlert {
  /** Unique alert ID */
  id: string;
  /** Type of opportunity */
  type: OpportunityType;
  /** Alert priority for UI display */
  priority: OpportunityPriority;
  /** Main alert title */
  title: string;
  /** Detailed message with specifics */
  message: string;
  /** Potential earnings from this opportunity (cents) */
  potentialEarningsCents: number | null;
  /** Rate multiplier if applicable */
  rateMultiplier: number | null;
  /** Model ID if model-specific */
  modelId: string | null;
  /** Model name if model-specific */
  modelName: string | null;
  /** When the opportunity was detected */
  detectedAt: number;
  /** When the opportunity expires (if time-limited) */
  expiresAt: number | null;
  /** Whether user has dismissed this alert */
  isDismissed: boolean;
  /** Whether user has acted on this alert */
  isActedOn: boolean;
  /** Suggested action button text */
  actionLabel: string | null;
  /** Action command to execute */
  actionCommand: string | null;
}

/**
 * Model demand data for heat map display
 */
export interface ModelDemand {
  /** Model ID */
  modelId: string;
  /** Model name for display */
  modelName: string;
  /** Current demand level */
  demandLevel: DemandLevel;
  /** Demand score 0-100 for heat map visualization */
  demandScore: number;
  /** Current rate multiplier */
  rateMultiplier: number;
  /** Current queue length */
  queueLength: number;
  /** Active workers for this model */
  activeWorkers: number;
  /** Jobs per minute throughput */
  throughputPerMinute: number;
  /** Whether user has this model enabled */
  isEnabled: boolean;
  /** Whether user has this model installed */
  isInstalled: boolean;
  /** Change from previous period (-100 to +100) */
  demandChange: number;
}

/**
 * Regional pricing data
 */
export interface RegionalPricing {
  /** Region identifier */
  regionId: string;
  /** Region display name */
  regionName: string;
  /** Average rate in cents */
  avgRateCents: number;
  /** Rate multiplier vs global average */
  premiumMultiplier: number;
  /** Active workers in region */
  activeWorkers: number;
  /** Queue depth */
  queueLength: number;
  /** Demand level */
  demandLevel: DemandLevel;
}

/**
 * Hourly earning window prediction
 */
export interface EarningWindow {
  /** Hour of day (0-23) */
  hour: number;
  /** Day of week (0=Sunday) */
  dayOfWeek: number;
  /** Predicted rate in cents */
  predictedRateCents: number;
  /** Rate multiplier vs base */
  rateMultiplier: number;
  /** Demand level */
  demandLevel: DemandLevel;
  /** Whether this is a recommended earning window */
  isRecommended: boolean;
  /** Historical accuracy of this prediction (0-1) */
  confidence: number;
}

/**
 * Smart scheduler configuration
 */
export interface SmartSchedulerConfig {
  /** Whether smart scheduling is enabled */
  isEnabled: boolean;
  /** Minimum rate multiplier to resume work */
  minRateMultiplier: number;
  /** Whether to auto-pause during detected gaming */
  autoPauseGaming: boolean;
  /** Whether to auto-resume after gaming */
  autoResumeAfterGaming: boolean;
  /** Preferred earning windows (hours of day) */
  preferredHours: number[];
  /** Whether to show resume prompts */
  showResumePrompts: boolean;
  /** Quiet hours start (hour of day, 0-23) */
  quietHoursStart: number | null;
  /** Quiet hours end (hour of day, 0-23) */
  quietHoursEnd: number | null;
}

/**
 * Gaming detection result
 */
export interface GamingDetection {
  /** Whether gaming is currently detected */
  isGaming: boolean;
  /** Detected game/application name if any */
  detectedApp: string | null;
  /** GPU usage percentage */
  gpuUsagePercent: number;
  /** Memory usage percentage */
  memoryUsagePercent: number;
  /** When gaming was first detected */
  detectedAt: number | null;
  /** Suggested resume time based on historical patterns */
  suggestedResumeAt: number | null;
  /** Potential earnings if waiting for suggested time */
  potentialEarningsCents: number | null;
}

/**
 * Market intelligence summary
 */
export interface MarketIntelligence {
  /** Current timestamp */
  timestamp: number;
  /** Overall network demand level */
  networkDemandLevel: DemandLevel;
  /** Global average rate in cents */
  globalAvgRateCents: number;
  /** User's current rate in cents */
  userCurrentRateCents: number;
  /** User's rate vs network average (e.g., 1.2 = 20% above) */
  rateVsAverage: number;
  /** Total active opportunities */
  activeOpportunityCount: number;
  /** Total potential earnings from all opportunities (cents) */
  totalPotentialEarningsCents: number;
  /** Best earning model right now */
  topModelId: string | null;
  /** Best earning model name */
  topModelName: string | null;
  /** Best model's rate multiplier */
  topModelMultiplier: number | null;
  /** Next predicted peak window */
  nextPeakWindowAt: number | null;
  /** Hours until next peak */
  hoursUntilPeak: number | null;
}

/**
 * Heat map cell data for visualization
 */
export interface HeatMapCell {
  /** Hour of day (0-23) */
  hour: number;
  /** Day of week (0=Sunday, 6=Saturday) */
  dayOfWeek: number;
  /** Intensity value 0-1 for coloring */
  intensity: number;
  /** Display value (rate multiplier, demand, etc.) */
  value: number;
  /** Tooltip text */
  tooltip: string;
}

/**
 * Heat map data structure
 */
export interface HeatMapData {
  /** Type of data shown */
  dataType: 'demand' | 'pricing' | 'earnings';
  /** Cells organized by day then hour */
  cells: HeatMapCell[][];
  /** Minimum value in dataset */
  minValue: number;
  /** Maximum value in dataset */
  maxValue: number;
  /** Current hour highlight */
  currentHour: number;
  /** Current day highlight */
  currentDay: number;
}

/**
 * Notification toast configuration
 */
export interface OpportunityToast {
  /** Alert being shown */
  alert: OpportunityAlert;
  /** Whether toast is visible */
  isVisible: boolean;
  /** Auto-dismiss timeout (ms) */
  autoHideDelay: number;
  /** Position on screen */
  position: 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';
}

/**
 * User preferences for opportunity alerts
 */
export interface OpportunityPreferences {
  /** Whether opportunity alerts are enabled */
  alertsEnabled: boolean;
  /** Minimum priority to show toast notifications */
  minToastPriority: OpportunityPriority;
  /** Whether to play sound for high-priority alerts */
  soundEnabled: boolean;
  /** Alert types user wants to receive */
  enabledAlertTypes: OpportunityType[];
  /** Maximum alerts to show in panel */
  maxVisibleAlerts: number;
  /** Whether to show earnings estimates */
  showEarningsEstimates: boolean;
}
