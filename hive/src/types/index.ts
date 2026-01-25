/**
 * Types Index
 *
 * This file exports all types from the types directory.
 * Types are organized into domain modules where they have
 * validation, selectors, formatters, or constants.
 *
 * ## Domain Modules (recommended for new code)
 *
 * - `@/types/worker` - Worker state, status, and scheduling types
 * - `@/types/reputation` - Achievement, tier, and feedback types
 * - `@/types/pool` - Pool management and membership types
 * - `@/types/pricing` - Dynamic pricing and estimation types
 *
 * ## Usage Examples
 *
 * ```typescript
 * // Import types from domain modules
 * import { WorkerState, WorkerStatus } from '@/types/worker';
 * import { formatWorkerStatus } from '@/types/worker/formatters';
 * import { isWorkerIdle } from '@/types/worker/validation';
 *
 * // Or import from barrel export (all types available)
 * import { WorkerState, GpuDevice, ActivityItem } from '@/types';
 * ```
 */

// Domain modules - these export types + utilities
export * from './worker';
export * from './reputation';
export * from './leaderboard';
export * from './pool';
export * from './pricing';
export * from './spot-bidding';

// Simple type files (no mixed concerns)
export * from './gpu';
export * from './models';
export * from './earnings';
export * from './config';
export * from './network';
export * from './activity';
export * from './network-health';
export * from './debug';
export * from './job-queue';
export * from './job-details';
export * from './constraints';
export * from './opportunity';
export * from './benchmark';
export * from './events';
export * from './alert-correlation';

// Marketplace types - export separately to avoid conflicts
// MarketplaceFilters exists in both files with different shapes
export * from './marketplace';

// Types from marketplace-models (using export type for isolatedModules compatibility)
export type {
  ModelAccessType,
  ModelCategory,
  MarketplaceModelPricing,
  ModelStats,
  ModelCreator,
  ModelVersion,
  AbTestVariant,
  AbTest,
  MarketplaceModel,
  MarketplaceModelFilters,
  MarketplaceSortBy,
  MarketplaceListResponse,
  UploadModelRequest,
  UploadModelResponse,
  AnalyticsDataPoint,
  RegionStats,
  ModelAnalytics,
  ModelRating,
  MarketplaceDownloadStatus,
  MarketplaceModelDownload,
} from './marketplace-models';

// Runtime values from marketplace-models
export {
  MODEL_CATEGORY_LABELS,
  formatCreditsToUsd,
  formatRevenueShare,
  getCategoryIcon,
  getAccessTypeLabel,
  getAccessTypeColor,
} from './marketplace-models';

// Prompt template types for community prompts
export type {
  PromptAuthor,
  PromptOutput,
  PromptTemplate,
  PromptStats,
  PromptRating,
  PromptSortBy,
  PromptFilters,
  PromptListResponse,
  SubmitPromptRequest,
  SubmitPromptResponse,
} from './prompt-templates';

// Runtime values from prompt-templates
export {
  formatPromptLikes,
  formatPromptCopies,
  PROMPT_SORT_OPTIONS,
  getPromptSortLabel,
} from './prompt-templates';

// Export standardized command response types
export * from './generated';
