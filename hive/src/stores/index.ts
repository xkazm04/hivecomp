// ============================================================================
// Domain Stores - Unified stores for new code
// These are the recommended stores for new features
// ============================================================================

export { useWorkerDomainStore } from './worker-domain-store';
export { useNetworkDomainStore } from './network-domain-store';
export { useEarningsDomainStore } from './earnings-domain-store';

// ============================================================================
// Consolidated Stores - Sprint 3 consolidation
// These replace multiple smaller stores with single, unified stores
// ============================================================================

// UI Settings - Replaces density-store, display-store, settings-store
export {
  useUISettingsStore,
  useDensitySettings,
  useDisplaySettings,
  useSettingsPanelState,
} from './ui-settings-store';

// Alert Store - Replaces availability-mismatch-store, buffer-overflow-store
export {
  useAlertStore,
  useAvailabilityAlerts,
  useBufferOverflowAlerts,
  useThermalThrottleAlerts,
  useCombinedAlerts,
  type Alert,
  type BaseAlert,
  type AvailabilityMismatchAlert as ConsolidatedAvailabilityAlert,
  type BufferOverflowAlert as ConsolidatedBufferAlert,
  type ThermalThrottleAlert,
} from './alert-store';

// Domain store event listeners
export {
  setupNetworkDomainEventListeners,
  cleanupNetworkDomainEventListeners,
} from './network-domain-store';

// Domain store date utilities
export {
  getCurrentLocalDateString,
  parseDateString,
  compareDateStrings,
  getMillisSinceMidnight,
  getUserTimezone,
} from './worker-domain-store';

// ============================================================================
// Individual Stores - Backward compatible exports
// These are re-exports from individual store files for existing components
// ============================================================================

// Worker store - Worker status and job management
export { useWorkerStore, hasActiveJob, getJobProgressPercent } from './worker-store';

// GPU store - GPU detection and stats
export {
  useGpuStore,
  getSelectedDeviceId,
  getSelectedDeviceVram,
  type GpuDetectionSource,
} from './gpu-store';

// Activity store - Activity feed management
export { useActivityStore } from './activity-store';

// Constraint store - Worker constraints
export { useConstraintStore } from './constraint-store';

// Models store - Model management
export { useModelsStore } from './models-store';

// Benchmark store - GPU benchmarking
export { useBenchmarkStore, getEstimatedImprovement } from './benchmark-store';

// Connection store - Network connection
export {
  useConnectionStore,
  setupConnectionEventListeners,
  cleanupConnectionEventListeners,
} from './connection-store';

// Network health store - Network diagnostics
export {
  useNetworkHealthStore,
  setupNetworkHealthEventListeners,
  cleanupNetworkHealthEventListeners,
  getQualityColor,
  getQualityBgColor,
  getQualityLabel,
  formatLatency,
  formatSpeed,
} from './network-health-store';

// Job store - Current job management
export { useJobStore, cancelCurrentJob } from './job-store';

// Job queue store - Queue management
export {
  useJobQueueStore,
  setupJobQueueEventListeners,
  cleanupJobQueueEventListeners,
  formatQueueDepth,
  formatWaitTime,
  getQueueDepthColor,
  getWorkModeLabel,
  getWorkModeDescription,
  getPriorityBadgeStyle,
} from './job-queue-store';

// Job details store - Expandable job card details with logs, metrics, and output
export {
  useJobDetailsStore,
  setupJobDetailsEventListeners,
  cleanupJobDetailsEventListeners,
  createMockJobDetails,
} from './job-details-store';

// Opportunity store - Opportunity alerts and market intelligence
export {
  useOpportunityStore,
  setupOpportunityEventListeners,
  cleanupOpportunityEventListeners,
  selectActiveAlerts,
  selectTotalPotentialEarnings,
  formatOpportunityType,
  getPriorityColor,
  getPriorityBgColor,
} from './opportunity-store';

// Earnings store - Earnings tracking
export { useEarningsStore } from './earnings-store';

// Pricing store - Dynamic pricing
export {
  usePricingStore,
  formatRate,
  formatMultiplier,
  getDemandColor,
  getTierBadgeStyle,
} from './pricing-store';

// Spot Bidding store - AWS Spot-instance style bidding for premium jobs
export {
  useSpotBiddingStore,
  useSpotBidEnabled,
  useActiveBid,
  useMarketStats,
  useBidSuggestion,
  useSpotAnalytics,
  getMarketConditionColor,
  getMarketConditionLabel,
  getRiskLevelColor,
  formatJobType,
} from './spot-bidding-store';

// Reputation store - Worker reputation
export {
  useReputationStore,
  useReputationStats,
  useAchievements,
  useRecentFeedback,
} from './reputation-store';

// Marketplace store - Worker marketplace (for developers)
export { useMarketplaceStore } from './marketplace-store';

// Marketplace models store - Model marketplace
export { useMarketplaceModelsStore } from './marketplace-models-store';

// Model comparison store - Compare up to 4 models side-by-side
export {
  useModelComparisonStore,
  selectComparisonCount,
  selectCanCompare,
  MAX_COMPARISON_MODELS,
} from './model-comparison-store';

// Prompt templates store - Community prompts
export {
  usePromptTemplatesStore,
  selectPinnedPrompts,
  selectUnpinnedPrompts,
  selectTopPrompts,
  selectPromptsByAuthor,
  selectIsPromptLiked,
} from './prompt-templates-store';

// Pool store - Worker pools
export {
  usePoolStore,
  isSelectedPoolAdmin,
  isSelectedPoolOwner,
  getSelectedPoolRole,
  isMemberOf,
} from './pool-store';

// Buffer overflow store - Alert management
export { useBufferOverflowStore, type BufferOverflowAlert } from './buffer-overflow-store';

// Availability mismatch store - Alert management
export {
  useAvailabilityMismatchStore,
  type AvailabilityMismatchAlert,
} from './availability-mismatch-store';

// ============================================================================
// Utility Stores - Smaller, independent stores
// ============================================================================

// User store - User type selection (developer/worker)
export { useUserStore, type UserType } from './user-store';

// Settings store - Settings UI state
export { useSettingsStore, type SettingsSection } from './settings-store';

// Onboarding store - Onboarding wizard state
export {
  useOnboardingStore,
  hasDetectedGpu,
  getDetectedGpuName,
  getDetectedGpuVram,
  hasEarningsEstimate,
  getMinEstimatedEarnings,
  getMaxEstimatedEarnings,
  getCurrentStepIndex,
  getTotalSteps,
  isFirstStep,
  isLastStep,
  isModelDownloaded,
  getDownloadedModelCount,
  isReadyForCompletion,
  type OnboardingStep,
} from './onboarding-store';

// Display store - Display preferences (panel connections, beginner mode)
export { useDisplayStore } from './display-store';

// Density store - UI density settings
export { useDensityStore, type DensityMode } from './density-store';

// Smart alert store - Datadog-style intelligent alert grouping
export {
  useSmartAlertStore,
  useActiveGroups,
  useGroupingStats,
  useSmartGroupingConfig,
  useSelectedGroup,
  useSelectedAlert,
  useCriticalGroupsCount,
} from './smart-alert-store';

// Uptime SLA store - Render Network-style reliability tracking
export {
  useUptimeSLAStore,
  useMonthlyUptimePercent,
  useReliabilityGrade,
  useCurrentStreak,
  useLongestStreak,
  useHasPriorityAccess,
  useIsUptimeOnline,
  useDailyRecords,
  getReliabilityGrade,
  getGradeColor,
  getGradeBgColor,
  getGradeBorderColor,
  getGradeLabel,
  formatUptimePercent,
  formatStreakDays,
  type ReliabilityGrade,
  type DailyUptimeRecord,
  type WeeklyUptimeSummary,
  type MonthlyUptimeSummary,
} from './uptime-sla-store';

// Background download store - Dropbox-style background downloads with tray progress
export {
  useBackgroundDownloadStore,
  getTotalProgress,
  getActiveDownloadCount,
  hasActiveDownloads,
  getUnnotifiedCompletions,
  getTotalSpeed,
  getEstimatedTimeRemaining,
  sendDownloadCompleteNotification,
  updateTrayDownloadProgress,
  clearTrayDownloadProgress,
  setupBackgroundDownloadListeners,
  type BackgroundDownloadProgress,
  type BackgroundDownloadState,
} from './background-download-store';

// Predictive health store - Golem-style predictive connection health alerts
export {
  usePredictiveHealthStore,
  selectActiveAlerts as selectActiveHealthAlerts,
  selectCriticalAlerts,
  selectWarningAlerts,
  selectHasActiveAlerts,
  selectAlertCount,
} from './predictive-health-store';

// Connection history store - Discord-style connection quality timeline
export {
  useConnectionHistoryStore,
  selectTimelineSegments,
  selectSummary,
  selectIsRecording,
  selectMissedOpportunities,
  selectPoorConnectionPeriods,
  selectTotalEarningsImpact,
  type ConnectionHistoryRecord,
  type TimelineSegment,
  type ConnectionSummary,
} from './connection-history-store';

// Leaderboard store - Folding@Home-style contribution leaderboards
export {
  useLeaderboardStore,
  useLeaderboardEntries,
  useCurrentUserRank,
  useTeamLeaderboardEntries,
  useContributionHistory,
  useMilestoneBadges,
  useUnlockedMilestoneBadges,
  useLeaderboardSettings,
  useLeaderboardPeriod,
  useLeaderboardCategory,
  useIsAnonymousMode,
} from './leaderboard-store';

// Cache store - Intelligent data caching with TTL
export {
  useCacheStore,
  useCacheOperations,
  useCacheMetrics,
  useNamespacedCache,
  selectHitRate,
  selectTotalEntries,
  selectNamespaceMetrics,
  selectIsEnabled,
  selectRecentEvents,
  selectApiCallReduction,
} from './cache-store';
