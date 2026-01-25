import { create } from 'zustand';
import { invoke } from '@/lib/tauri';
import type {
  PromptTemplate,
  PromptFilters,
  PromptSortBy,
  PromptListResponse,
  SubmitPromptRequest,
  SubmitPromptResponse,
} from '@/types/prompt-templates';

interface PromptTemplatesState {
  // Browse state
  prompts: PromptTemplate[];
  selectedPrompt: PromptTemplate | null;
  filters: PromptFilters;
  sortBy: PromptSortBy;
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
  isLoading: boolean;
  error: string | null;

  // Current model context
  currentModelId: string | null;

  // User's liked prompts
  likedPromptIds: Set<string>;

  // Actions
  fetchPrompts: (modelId: string) => Promise<void>;
  fetchPrompt: (promptId: string) => Promise<void>;
  setFilters: (filters: PromptFilters) => void;
  setSortBy: (sortBy: PromptSortBy) => void;
  setPage: (page: number) => void;
  resetFilters: () => void;

  // User actions
  submitPrompt: (request: SubmitPromptRequest) => Promise<SubmitPromptResponse>;
  likePrompt: (promptId: string) => Promise<void>;
  unlikePrompt: (promptId: string) => Promise<void>;
  copyPrompt: (promptId: string) => Promise<void>;
  ratePrompt: (promptId: string, rating: number, review?: string) => Promise<void>;
  reportPrompt: (promptId: string, reason: string) => Promise<void>;

  // Creator actions (model owner)
  pinPrompt: (promptId: string) => Promise<void>;
  unpinPrompt: (promptId: string) => Promise<void>;
  deletePrompt: (promptId: string) => Promise<void>;

  // Reset state
  reset: () => void;
}

const defaultFilters: PromptFilters = {
  hideNsfw: true,
};

export const usePromptTemplatesStore = create<PromptTemplatesState>((set, get) => ({
  // Initial state
  prompts: [],
  selectedPrompt: null,
  filters: defaultFilters,
  sortBy: 'popular',
  page: 1,
  pageSize: 12,
  total: 0,
  hasMore: false,
  isLoading: false,
  error: null,
  currentModelId: null,
  likedPromptIds: new Set(),

  // Fetch prompts for a model
  fetchPrompts: async (modelId: string) => {
    const { filters, sortBy, page, pageSize } = get();
    set({ isLoading: true, error: null, currentModelId: modelId });

    try {
      const response = await invoke<PromptListResponse>('get_model_prompts', {
        modelId,
        filters: Object.keys(filters).length > 0 ? filters : null,
        sortBy,
        page,
        pageSize,
      });

      set({
        prompts: response.prompts,
        total: response.total,
        hasMore: response.hasMore,
        isLoading: false,
      });
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : 'Failed to fetch prompts',
        isLoading: false,
      });
    }
  },

  // Fetch single prompt
  fetchPrompt: async (promptId: string) => {
    set({ isLoading: true, error: null });

    try {
      const prompt = await invoke<PromptTemplate>('get_prompt', { promptId });
      set({ selectedPrompt: prompt, isLoading: false });
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : 'Failed to fetch prompt',
        isLoading: false,
      });
    }
  },

  // Filter and sort actions
  setFilters: (filters: PromptFilters) => {
    set({ filters, page: 1 });
    const { currentModelId } = get();
    if (currentModelId) {
      get().fetchPrompts(currentModelId);
    }
  },

  setSortBy: (sortBy: PromptSortBy) => {
    set({ sortBy, page: 1 });
    const { currentModelId } = get();
    if (currentModelId) {
      get().fetchPrompts(currentModelId);
    }
  },

  setPage: (page: number) => {
    set({ page });
    const { currentModelId } = get();
    if (currentModelId) {
      get().fetchPrompts(currentModelId);
    }
  },

  resetFilters: () => {
    set({ filters: defaultFilters, sortBy: 'popular', page: 1 });
    const { currentModelId } = get();
    if (currentModelId) {
      get().fetchPrompts(currentModelId);
    }
  },

  // Submit a new prompt
  submitPrompt: async (request: SubmitPromptRequest) => {
    const response = await invoke<SubmitPromptResponse>('submit_prompt', { request });
    // Refresh prompts after submission
    const { currentModelId } = get();
    if (currentModelId) {
      get().fetchPrompts(currentModelId);
    }
    return response;
  },

  // Like a prompt
  likePrompt: async (promptId: string) => {
    await invoke('like_prompt', { promptId });
    set((state) => ({
      likedPromptIds: new Set([...state.likedPromptIds, promptId]),
      prompts: state.prompts.map((p) =>
        p.id === promptId ? { ...p, stats: { ...p.stats, likes: p.stats.likes + 1 } } : p
      ),
    }));
  },

  // Unlike a prompt
  unlikePrompt: async (promptId: string) => {
    await invoke('unlike_prompt', { promptId });
    set((state) => {
      const newLikedIds = new Set(state.likedPromptIds);
      newLikedIds.delete(promptId);
      return {
        likedPromptIds: newLikedIds,
        prompts: state.prompts.map((p) =>
          p.id === promptId
            ? { ...p, stats: { ...p.stats, likes: Math.max(0, p.stats.likes - 1) } }
            : p
        ),
      };
    });
  },

  // Copy a prompt (tracks usage)
  copyPrompt: async (promptId: string) => {
    await invoke('copy_prompt', { promptId });
    set((state) => ({
      prompts: state.prompts.map((p) =>
        p.id === promptId ? { ...p, stats: { ...p.stats, copies: p.stats.copies + 1 } } : p
      ),
    }));
  },

  // Rate a prompt
  ratePrompt: async (promptId: string, rating: number, review?: string) => {
    await invoke('rate_prompt', { promptId, rating, review });
    // Refresh prompts to get updated rating
    const { currentModelId } = get();
    if (currentModelId) {
      get().fetchPrompts(currentModelId);
    }
  },

  // Report a prompt
  reportPrompt: async (promptId: string, reason: string) => {
    await invoke('report_prompt', { promptId, reason });
  },

  // Pin a prompt (model owner only)
  pinPrompt: async (promptId: string) => {
    await invoke('pin_prompt', { promptId });
    set((state) => ({
      prompts: state.prompts.map((p) => (p.id === promptId ? { ...p, isPinned: true } : p)),
    }));
  },

  // Unpin a prompt (model owner only)
  unpinPrompt: async (promptId: string) => {
    await invoke('unpin_prompt', { promptId });
    set((state) => ({
      prompts: state.prompts.map((p) => (p.id === promptId ? { ...p, isPinned: false } : p)),
    }));
  },

  // Delete a prompt (author or model owner)
  deletePrompt: async (promptId: string) => {
    await invoke('delete_prompt', { promptId });
    set((state) => ({
      prompts: state.prompts.filter((p) => p.id !== promptId),
      total: state.total - 1,
    }));
  },

  // Reset state
  reset: () => {
    set({
      prompts: [],
      selectedPrompt: null,
      filters: defaultFilters,
      sortBy: 'popular',
      page: 1,
      total: 0,
      hasMore: false,
      isLoading: false,
      error: null,
      currentModelId: null,
    });
  },
}));

// Selectors
export const selectPinnedPrompts = (state: PromptTemplatesState): PromptTemplate[] =>
  state.prompts.filter((p) => p.isPinned);

export const selectUnpinnedPrompts = (state: PromptTemplatesState): PromptTemplate[] =>
  state.prompts.filter((p) => !p.isPinned);

export const selectTopPrompts = (
  state: PromptTemplatesState,
  limit: number = 5
): PromptTemplate[] =>
  [...state.prompts].sort((a, b) => b.stats.likes - a.stats.likes).slice(0, limit);

export const selectPromptsByAuthor = (
  state: PromptTemplatesState,
  authorId: string
): PromptTemplate[] => state.prompts.filter((p) => p.author.id === authorId);

export const selectIsPromptLiked = (state: PromptTemplatesState, promptId: string): boolean =>
  state.likedPromptIds.has(promptId);
