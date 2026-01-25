// Marketplace model types for fine-tuned models

export type ModelAccessType = 'public' | 'private' | 'pay_per_use';

export type ModelCategory =
  | 'product_photography'
  | 'anime'
  | 'architecture'
  | 'portrait'
  | 'landscape'
  | 'abstract'
  | 'logo'
  | 'render_3d'
  | 'photorealistic'
  | 'fantasy'
  | 'other';

export const MODEL_CATEGORY_LABELS: Record<ModelCategory, string> = {
  product_photography: 'Product Photography',
  anime: 'Anime',
  architecture: 'Architecture',
  portrait: 'Portrait',
  landscape: 'Landscape',
  abstract: 'Abstract',
  logo: 'Logo & Branding',
  render_3d: '3D Rendering',
  photorealistic: 'Photorealistic',
  fantasy: 'Fantasy & Sci-Fi',
  other: 'Other',
};

export interface MarketplaceModelPricing {
  pricePerGeneration: number;
  creatorRevenueShare: number;
  workerRevenueShare: number;
  platformFee: number;
  minPrice: number;
  maxPrice: number;
}

export interface ModelStats {
  totalGenerations: number;
  totalRevenue: number;
  averageRating: number;
  ratingCount: number;
  uniqueUsers: number;
  activeWorkers: number;
  avgGenerationTimeMs: number;
  successRate: number;
}

export interface ModelCreator {
  id: string;
  name: string;
  avatarUrl: string | null;
  isVerified: boolean;
  totalModels: number;
  totalRevenue: number;
  averageRating: number;
}

export interface ModelVersion {
  version: string;
  releaseNotes: string;
  sizeBytes: number;
  checksum: string;
  downloadUrl: string;
  releasedAt: number;
  isLatest: boolean;
}

export interface AbTestVariant {
  variantId: string;
  modelVersion: string;
  trafficPercentage: number;
  generations: number;
  conversionRate: number;
  avgLatencyMs: number;
}

export interface AbTest {
  id: string;
  name: string;
  modelId: string;
  variants: AbTestVariant[];
  startedAt: number;
  endedAt: number | null;
  isActive: boolean;
  winnerVariantId: string | null;
}

export interface MarketplaceModel {
  id: string;
  name: string;
  description: string;
  tagline: string;
  category: ModelCategory;
  tags: string[];
  baseModel: string;
  version: string;
  versions: ModelVersion[];
  sizeBytes: number;
  minVramMb: number;
  recommendedVramMb: number;
  checksum: string;
  downloadUrl: string;
  previewImages: string[];
  creator: ModelCreator;
  pricing: MarketplaceModelPricing;
  accessType: ModelAccessType;
  allowedUsers: string[];
  stats: ModelStats;
  isInstalled: boolean;
  isEnabled: boolean;
  createdAt: number;
  updatedAt: number;
  autoUpdateEnabled: boolean;
}

export interface MarketplaceModelFilters {
  query?: string;
  category?: ModelCategory;
  tags?: string[];
  baseModel?: string;
  accessType?: ModelAccessType;
  minRating?: number;
  maxPrice?: number;
  maxVramMb?: number;
  onlyInstalled?: boolean;
  onlyVerifiedCreators?: boolean;
}

/** @deprecated Use MarketplaceModelFilters instead */
export type MarketplaceFilters = MarketplaceModelFilters;

export type MarketplaceSortBy =
  | 'popular'
  | 'rating'
  | 'newest'
  | 'price_low'
  | 'price_high'
  | 'revenue';

export interface MarketplaceListResponse {
  models: MarketplaceModel[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export interface UploadModelRequest {
  name: string;
  description: string;
  tagline: string;
  category: ModelCategory;
  tags: string[];
  baseModel: string;
  version: string;
  minVramMb: number;
  recommendedVramMb: number;
  previewImagePaths: string[];
  pricing: MarketplaceModelPricing;
  accessType: ModelAccessType;
  allowedUsers: string[];
  autoUpdateEnabled: boolean;
}

export interface UploadModelResponse {
  modelId: string;
  uploadUrl: string;
  previewUploadUrls: string[];
  expiresAt: number;
}

export interface AnalyticsDataPoint {
  timestamp: number;
  generations: number;
  revenue: number;
  uniqueUsers: number;
  avgLatencyMs: number;
  errors: number;
}

export interface RegionStats {
  region: string;
  generations: number;
  percentage: number;
}

export interface ModelAnalytics {
  modelId: string;
  startTime: number;
  endTime: number;
  granularity: string;
  dataPoints: AnalyticsDataPoint[];
  summary: ModelStats;
  topRegions: RegionStats[];
  retentionRate: number;
}

export interface ModelRating {
  modelId: string;
  rating: number;
  review: string | null;
  createdAt: number;
}

export type MarketplaceDownloadStatus =
  | 'queued'
  | 'downloading'
  | 'verifying'
  | 'complete'
  | 'failed'
  | 'cancelled';

export interface MarketplaceModelDownload {
  modelId: string;
  modelName: string;
  status: MarketplaceDownloadStatus;
  progress: number;
  downloadedBytes: number;
  totalBytes: number;
  speedBps: number;
  etaSeconds: number | null;
  error: string | null;
}

// Helper functions

export function formatCreditsToUsd(credits: number): string {
  return `$${(credits * 0.0001).toFixed(4)}`;
}

export function formatRevenueShare(share: number): string {
  return `${share}%`;
}

export function getCategoryIcon(category: ModelCategory): string {
  const icons: Record<ModelCategory, string> = {
    product_photography: '📦',
    anime: '🎨',
    architecture: '🏛️',
    portrait: '👤',
    landscape: '🏞️',
    abstract: '🌀',
    logo: '🔷',
    render_3d: '🎲',
    photorealistic: '📷',
    fantasy: '🐉',
    other: '✨',
  };
  return icons[category];
}

export function getAccessTypeLabel(accessType: ModelAccessType): string {
  const labels: Record<ModelAccessType, string> = {
    public: 'Public',
    private: 'Private',
    pay_per_use: 'Pay Per Use',
  };
  return labels[accessType];
}

export function getAccessTypeColor(accessType: ModelAccessType): string {
  const colors: Record<ModelAccessType, string> = {
    public: 'text-green-400',
    private: 'text-yellow-400',
    pay_per_use: 'text-cyan-400',
  };
  return colors[accessType];
}
