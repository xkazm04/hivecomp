/**
 * Marketplace types for developer dashboard
 */

export type SortBy =
  | 'price_asc'
  | 'price_desc'
  | 'reputation_desc'
  | 'latency_asc'
  | 'jobs_completed_desc';

export interface MarketplaceWorker {
  id: string;
  nodeId: string;
  gpuName: string | null;
  gpuVramMb: number | null;
  gpuVendor: string | null;
  supportedModels: string[];
  maxResolution: number;
  region: string | null;
  isOnline: boolean;
  isAvailable: boolean;
  reputationScore: number;
  totalJobsCompleted: number;
  totalJobsFailed: number;
  avgGenerationTimeMs: number | null;
  pricePerImage: number;
}

export interface MarketplaceFilters {
  model?: string;
  minReputation?: number;
  maxLatencyMs?: number;
  minJobsCompleted?: number;
  maxPrice?: number;
  minVramMb?: number;
  gpuVendor?: string;
  region?: string;
  onlyOnline?: boolean;
  onlyAvailable?: boolean;
}

export interface MarketplaceResponse {
  workers: MarketplaceWorker[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export interface MarketplaceStats {
  totalWorkers: number;
  onlineWorkers: number;
  availableWorkers: number;
  avgPricePerImage: number;
  totalVramGb: number;
  avgLatencyMs: number | null;
  modelsAvailable: string[];
}

export interface MarketplaceQuery {
  page?: number;
  pageSize?: number;
  sortBy?: SortBy;
  filters?: MarketplaceFilters;
}
