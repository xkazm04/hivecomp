import { create } from 'zustand';
import { invoke } from '@/lib/tauri';
import type {
  MarketplaceModel,
  MarketplaceFilters,
  MarketplaceSortBy,
  MarketplaceListResponse,
  ModelAnalytics,
  AbTest,
  MarketplaceModelPricing,
  ModelAccessType,
  MarketplaceModelDownload,
  UploadModelRequest,
  UploadModelResponse,
  ModelVersion,
  AbTestVariant,
} from '@/types/marketplace-models';

interface MarketplaceModelsState {
  // Browse state
  models: MarketplaceModel[];
  selectedModel: MarketplaceModel | null;
  filters: MarketplaceFilters;
  sortBy: MarketplaceSortBy;
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
  isLoading: boolean;
  error: string | null;

  // My models (for creators)
  myModels: MarketplaceModel[];
  isLoadingMyModels: boolean;

  // Analytics
  analytics: ModelAnalytics | null;
  isLoadingAnalytics: boolean;

  // A/B Tests
  abTests: AbTest[];
  isLoadingAbTests: boolean;

  // Downloads
  downloads: Record<string, MarketplaceModelDownload>;

  // Model updates
  availableUpdates: Array<{ modelId: string; version: ModelVersion }>;

  // Actions
  fetchModels: () => Promise<void>;
  fetchModel: (modelId: string) => Promise<void>;
  setFilters: (filters: MarketplaceFilters) => void;
  setSortBy: (sortBy: MarketplaceSortBy) => void;
  setPage: (page: number) => void;
  resetFilters: () => void;

  // Creator actions
  fetchMyModels: () => Promise<void>;
  uploadModel: (request: UploadModelRequest) => Promise<UploadModelResponse>;
  updatePricing: (modelId: string, pricing: MarketplaceModelPricing) => Promise<void>;
  updateAccess: (
    modelId: string,
    accessType: ModelAccessType,
    allowedUsers?: string[]
  ) => Promise<void>;

  // Analytics
  fetchAnalytics: (
    modelId: string,
    startTime?: number,
    endTime?: number,
    granularity?: string
  ) => Promise<void>;

  // A/B Testing
  fetchAbTests: (modelId: string) => Promise<void>;
  createAbTest: (modelId: string, name: string, variants: AbTestVariant[]) => Promise<AbTest>;
  endAbTest: (testId: string, winnerId: string) => Promise<void>;

  // Worker actions
  downloadModel: (modelId: string) => Promise<void>;
  setModelEnabled: (modelId: string, enabled: boolean) => Promise<void>;
  rateModel: (modelId: string, rating: number, review?: string) => Promise<void>;

  // Updates
  checkForUpdates: () => Promise<void>;

  // Version management
  fetchVersions: (modelId: string) => Promise<ModelVersion[]>;
  uploadVersion: (modelId: string, version: string, releaseNotes: string) => Promise<string>;
}

const defaultFilters: MarketplaceFilters = {};

export const useMarketplaceModelsStore = create<MarketplaceModelsState>((set, get) => ({
  // Initial state
  models: [],
  selectedModel: null,
  filters: defaultFilters,
  sortBy: 'popular',
  page: 1,
  pageSize: 20,
  total: 0,
  hasMore: false,
  isLoading: false,
  error: null,
  myModels: [],
  isLoadingMyModels: false,
  analytics: null,
  isLoadingAnalytics: false,
  abTests: [],
  isLoadingAbTests: false,
  downloads: {},
  availableUpdates: [],

  // Fetch marketplace models
  fetchModels: async () => {
    const { filters, sortBy, page, pageSize } = get();
    set({ isLoading: true, error: null });

    try {
      const response = await invoke<MarketplaceListResponse>('get_marketplace_models', {
        filters: Object.keys(filters).length > 0 ? filters : null,
        sortBy,
        page,
        pageSize,
      });

      set({
        models: response.models,
        total: response.total,
        hasMore: response.hasMore,
        isLoading: false,
      });
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : 'Failed to fetch models',
        isLoading: false,
      });
    }
  },

  // Fetch single model
  fetchModel: async (modelId: string) => {
    set({ isLoading: true, error: null });

    try {
      const model = await invoke<MarketplaceModel>('get_marketplace_model', { modelId });
      set({ selectedModel: model, isLoading: false });
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : 'Failed to fetch model',
        isLoading: false,
      });
    }
  },

  // Filter and sort actions
  setFilters: (filters: MarketplaceFilters) => {
    set({ filters, page: 1 });
    get().fetchModels();
  },

  setSortBy: (sortBy: MarketplaceSortBy) => {
    set({ sortBy, page: 1 });
    get().fetchModels();
  },

  setPage: (page: number) => {
    set({ page });
    get().fetchModels();
  },

  resetFilters: () => {
    set({ filters: defaultFilters, sortBy: 'popular', page: 1 });
    get().fetchModels();
  },

  // Fetch user's own models
  fetchMyModels: async () => {
    set({ isLoadingMyModels: true });

    try {
      const models = await invoke<MarketplaceModel[]>('get_my_models');
      set({ myModels: models, isLoadingMyModels: false });
    } catch (error) {
      console.error('Failed to fetch my models:', error);
      set({ isLoadingMyModels: false });
    }
  },

  // Upload a new model
  uploadModel: async (request: UploadModelRequest) => {
    const response = await invoke<UploadModelResponse>('upload_marketplace_model', { request });
    // Refresh my models after upload
    get().fetchMyModels();
    return response;
  },

  // Update model pricing
  updatePricing: async (modelId: string, pricing: MarketplaceModelPricing) => {
    await invoke('update_model_pricing', { modelId, pricing });
    // Refresh data
    get().fetchMyModels();
    if (get().selectedModel?.id === modelId) {
      get().fetchModel(modelId);
    }
  },

  // Update model access control
  updateAccess: async (modelId: string, accessType: ModelAccessType, allowedUsers?: string[]) => {
    await invoke('update_model_access', { modelId, accessType, allowedUsers });
    get().fetchMyModels();
    if (get().selectedModel?.id === modelId) {
      get().fetchModel(modelId);
    }
  },

  // Fetch analytics for a model
  fetchAnalytics: async (
    modelId: string,
    startTime?: number,
    endTime?: number,
    granularity?: string
  ) => {
    set({ isLoadingAnalytics: true });

    try {
      const analytics = await invoke<ModelAnalytics>('get_model_analytics', {
        modelId,
        startTime,
        endTime,
        granularity,
      });
      set({ analytics, isLoadingAnalytics: false });
    } catch (error) {
      console.error('Failed to fetch analytics:', error);
      set({ isLoadingAnalytics: false });
    }
  },

  // Fetch A/B tests
  fetchAbTests: async (modelId: string) => {
    set({ isLoadingAbTests: true });

    try {
      const tests = await invoke<AbTest[]>('get_ab_tests', { modelId });
      set({ abTests: tests, isLoadingAbTests: false });
    } catch (error) {
      console.error('Failed to fetch A/B tests:', error);
      set({ isLoadingAbTests: false });
    }
  },

  // Create A/B test
  createAbTest: async (modelId: string, name: string, variants: AbTestVariant[]) => {
    const test = await invoke<AbTest>('create_ab_test', { modelId, name, variants });
    get().fetchAbTests(modelId);
    return test;
  },

  // End A/B test
  endAbTest: async (testId: string, winnerId: string) => {
    await invoke('end_ab_test', { testId, winnerVariantId: winnerId });
    const currentModel = get().selectedModel;
    if (currentModel) {
      get().fetchAbTests(currentModel.id);
    }
  },

  // Download model (for workers)
  downloadModel: async (modelId: string) => {
    try {
      const download = await invoke<MarketplaceModelDownload>('download_marketplace_model', {
        modelId,
      });
      set((state) => ({
        downloads: {
          ...state.downloads,
          [modelId]: download,
        },
      }));
    } catch (error) {
      console.error('Failed to start download:', error);
    }
  },

  // Enable/disable model for serving
  setModelEnabled: async (modelId: string, enabled: boolean) => {
    await invoke('set_marketplace_model_enabled', { modelId, enabled });
    get().fetchModels();
  },

  // Rate a model
  rateModel: async (modelId: string, rating: number, review?: string) => {
    await invoke('rate_model', { modelId, rating, review });
    get().fetchModel(modelId);
  },

  // Check for updates
  checkForUpdates: async () => {
    const { models } = get();
    const installedModels = models
      .filter((m) => m.isInstalled)
      .map((m) => [m.id, m.version] as [string, string]);

    if (installedModels.length === 0) return;

    try {
      const updates = await invoke<Array<[string, ModelVersion]>>('check_model_updates', {
        installedModels,
      });
      set({
        availableUpdates: updates.map(([modelId, version]) => ({ modelId, version })),
      });
    } catch (error) {
      console.error('Failed to check for updates:', error);
    }
  },

  // Fetch model versions
  fetchVersions: async (modelId: string) => {
    return await invoke<ModelVersion[]>('get_model_versions', { modelId });
  },

  // Upload new version
  uploadVersion: async (modelId: string, version: string, releaseNotes: string) => {
    const uploadUrl = await invoke<string>('upload_model_version', {
      modelId,
      version,
      releaseNotes,
    });
    return uploadUrl;
  },
}));

// Selectors
export const selectInstalledModels = (state: MarketplaceModelsState): MarketplaceModel[] =>
  state.models.filter((m) => m.isInstalled);

export const selectEnabledModels = (state: MarketplaceModelsState): MarketplaceModel[] =>
  state.models.filter((m) => m.isInstalled && m.isEnabled);

export const selectModelsByCategory = (
  state: MarketplaceModelsState,
  category: string
): MarketplaceModel[] => state.models.filter((m) => m.category === category);

export const selectTotalEarnings = (state: MarketplaceModelsState): number =>
  state.myModels.reduce((sum, m) => sum + m.stats.totalRevenue, 0);

export const selectActiveAbTests = (state: MarketplaceModelsState): AbTest[] =>
  state.abTests.filter((t) => t.isActive);
