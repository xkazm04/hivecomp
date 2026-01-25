import { create } from 'zustand';
import type { MarketplaceModel } from '@/types/marketplace-models';

// Maximum number of models that can be compared at once
export const MAX_COMPARISON_MODELS = 4;

interface ModelComparisonState {
  // Selected models for comparison
  selectedModels: MarketplaceModel[];

  // UI state
  isComparisonVisible: boolean;

  // Actions
  addModel: (model: MarketplaceModel) => boolean;
  removeModel: (modelId: string) => void;
  toggleModel: (model: MarketplaceModel) => boolean;
  clearSelection: () => void;
  isSelected: (modelId: string) => boolean;
  canAddMore: () => boolean;
  showComparison: () => void;
  hideComparison: () => void;
  toggleComparison: () => void;
}

export const useModelComparisonStore = create<ModelComparisonState>((set, get) => ({
  selectedModels: [],
  isComparisonVisible: false,

  addModel: (model: MarketplaceModel): boolean => {
    const { selectedModels } = get();

    // Check if already selected
    if (selectedModels.some((m) => m.id === model.id)) {
      return false;
    }

    // Check if max reached
    if (selectedModels.length >= MAX_COMPARISON_MODELS) {
      return false;
    }

    set({ selectedModels: [...selectedModels, model] });
    return true;
  },

  removeModel: (modelId: string): void => {
    const { selectedModels } = get();
    set({
      selectedModels: selectedModels.filter((m) => m.id !== modelId),
    });
  },

  toggleModel: (model: MarketplaceModel): boolean => {
    const { selectedModels, addModel, removeModel } = get();

    if (selectedModels.some((m) => m.id === model.id)) {
      removeModel(model.id);
      return false;
    } else {
      return addModel(model);
    }
  },

  clearSelection: (): void => {
    set({ selectedModels: [], isComparisonVisible: false });
  },

  isSelected: (modelId: string): boolean => {
    return get().selectedModels.some((m) => m.id === modelId);
  },

  canAddMore: (): boolean => {
    return get().selectedModels.length < MAX_COMPARISON_MODELS;
  },

  showComparison: (): void => {
    set({ isComparisonVisible: true });
  },

  hideComparison: (): void => {
    set({ isComparisonVisible: false });
  },

  toggleComparison: (): void => {
    set((state) => ({ isComparisonVisible: !state.isComparisonVisible }));
  },
}));

// Selectors
export const selectComparisonCount = (state: ModelComparisonState): number =>
  state.selectedModels.length;

export const selectCanCompare = (state: ModelComparisonState): boolean =>
  state.selectedModels.length >= 2;
