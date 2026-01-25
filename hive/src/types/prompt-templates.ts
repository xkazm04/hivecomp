// Prompt template types for community prompts feature
// CivitAI-style prompt sharing with models

export interface PromptAuthor {
  id: string;
  name: string;
  avatarUrl: string | null;
  isVerified: boolean;
}

export interface PromptOutput {
  id: string;
  imageUrl: string;
  thumbnailUrl: string;
  generationParams?: {
    steps?: number;
    cfgScale?: number;
    sampler?: string;
    seed?: number;
  };
}

export interface PromptTemplate {
  id: string;
  modelId: string;
  prompt: string;
  negativePrompt: string | null;
  title: string;
  description: string | null;
  author: PromptAuthor;
  outputs: PromptOutput[];
  stats: PromptStats;
  tags: string[];
  isPinned: boolean;
  isNsfw: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface PromptStats {
  likes: number;
  copies: number;
  generations: number;
  averageRating: number;
  ratingCount: number;
}

export interface PromptRating {
  promptId: string;
  rating: number;
  review: string | null;
  createdAt: number;
}

export type PromptSortBy = 'popular' | 'newest' | 'most_liked' | 'most_copied' | 'highest_rated';

export interface PromptFilters {
  query?: string;
  tags?: string[];
  authorId?: string;
  onlyPinned?: boolean;
  hideNsfw?: boolean;
}

export interface PromptListResponse {
  prompts: PromptTemplate[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export interface SubmitPromptRequest {
  modelId: string;
  title: string;
  prompt: string;
  negativePrompt?: string;
  description?: string;
  tags: string[];
  outputImagePaths: string[];
  generationParams?: {
    steps?: number;
    cfgScale?: number;
    sampler?: string;
    seed?: number;
  };
  isNsfw: boolean;
}

export interface SubmitPromptResponse {
  promptId: string;
  outputUploadUrls: string[];
}

// Helper functions

export function formatPromptLikes(likes: number): string {
  if (likes >= 1000000) {
    return `${(likes / 1000000).toFixed(1)}M`;
  }
  if (likes >= 1000) {
    return `${(likes / 1000).toFixed(1)}K`;
  }
  return likes.toString();
}

export function formatPromptCopies(copies: number): string {
  if (copies >= 1000000) {
    return `${(copies / 1000000).toFixed(1)}M`;
  }
  if (copies >= 1000) {
    return `${(copies / 1000).toFixed(1)}K`;
  }
  return copies.toString();
}

export const PROMPT_SORT_OPTIONS: { value: PromptSortBy; label: string }[] = [
  { value: 'popular', label: 'Most Popular' },
  { value: 'newest', label: 'Newest' },
  { value: 'most_liked', label: 'Most Liked' },
  { value: 'most_copied', label: 'Most Copied' },
  { value: 'highest_rated', label: 'Highest Rated' },
];

export function getPromptSortLabel(sortBy: PromptSortBy): string {
  const option = PROMPT_SORT_OPTIONS.find((o) => o.value === sortBy);
  return option?.label || 'Most Popular';
}
