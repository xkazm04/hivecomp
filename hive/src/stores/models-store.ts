import { create } from 'zustand';
import type { ModelListing, InstalledModel, DownloadState } from '@/types/models';

interface ModelsState {
  availableModels: ModelListing[];
  installedModels: InstalledModel[];
  downloadState: Record<string, DownloadState>;
  isLoading: boolean;
  error: string | null;

  // Actions
  setAvailableModels: (models: ModelListing[]) => void;
  setInstalledModels: (models: InstalledModel[]) => void;
  addInstalledModel: (model: InstalledModel) => void;
  removeInstalledModel: (modelId: string) => void;
  setDownloadState: (modelId: string, state: DownloadState) => void;
  clearDownloadState: (modelId: string) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
}

export const useModelsStore = create<ModelsState>((set) => ({
  availableModels: [],
  installedModels: [],
  downloadState: {},
  isLoading: false,
  error: null,

  setAvailableModels: (models) => set({ availableModels: models }),

  setInstalledModels: (models) => set({ installedModels: models }),

  addInstalledModel: (model) =>
    set((state) => ({
      installedModels: [...state.installedModels, model],
    })),

  removeInstalledModel: (modelId) =>
    set((state) => ({
      installedModels: state.installedModels.filter((m) => m.listing.id !== modelId),
    })),

  setDownloadState: (modelId, downloadState) =>
    set((state) => ({
      downloadState: {
        ...state.downloadState,
        [modelId]: downloadState,
      },
    })),

  clearDownloadState: (modelId) =>
    set((state) => {
      const { [modelId]: _, ...rest } = state.downloadState;
      return { downloadState: rest };
    }),

  setLoading: (isLoading) => set({ isLoading }),

  setError: (error) => set({ error }),
}));
