import { useEffect, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { PromptCard } from './PromptCard';
import { SubmitPromptModal } from './SubmitPromptModal';
import {
  usePromptTemplatesStore,
  selectPinnedPrompts,
  selectUnpinnedPrompts,
  selectIsPromptLiked,
} from '@/stores';
import {
  type PromptTemplate,
  type PromptSortBy,
  type SubmitPromptRequest,
  PROMPT_SORT_OPTIONS,
} from '@/types/prompt-templates';
import { cn } from '@/lib/cn';

interface CommunityPromptsProps {
  modelId: string;
  modelName: string;
  isModelOwner?: boolean;
}

export function CommunityPrompts({
  modelId,
  modelName,
  isModelOwner = false,
}: CommunityPromptsProps) {
  const {
    prompts,
    isLoading,
    error,
    total,
    page,
    hasMore,
    sortBy,
    filters,
    likedPromptIds,
    fetchPrompts,
    setFilters,
    setSortBy,
    setPage,
    submitPrompt,
    likePrompt,
    unlikePrompt,
    copyPrompt,
    pinPrompt,
    unpinPrompt,
    deletePrompt,
    reset,
  } = usePromptTemplatesStore();

  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedPrompt, setSelectedPrompt] = useState<PromptTemplate | null>(null);
  const [localQuery, setLocalQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  // Get pinned and unpinned prompts
  const pinnedPrompts = selectPinnedPrompts(usePromptTemplatesStore.getState());
  const unpinnedPrompts = selectUnpinnedPrompts(usePromptTemplatesStore.getState());

  useEffect(() => {
    fetchPrompts(modelId);
    return () => reset();
  }, [modelId, fetchPrompts, reset]);

  const handleSearch = useCallback(() => {
    setFilters({ ...filters, query: localQuery || undefined });
  }, [filters, localQuery, setFilters]);

  const handleSubmit = useCallback(
    async (request: SubmitPromptRequest) => {
      setIsSubmitting(true);
      try {
        await submitPrompt(request);
        setIsSubmitModalOpen(false);
      } finally {
        setIsSubmitting(false);
      }
    },
    [submitPrompt]
  );

  const handleLike = useCallback(
    async (promptId: string) => {
      try {
        await likePrompt(promptId);
      } catch (error) {
        console.error('Failed to like prompt:', error);
      }
    },
    [likePrompt]
  );

  const handleUnlike = useCallback(
    async (promptId: string) => {
      try {
        await unlikePrompt(promptId);
      } catch (error) {
        console.error('Failed to unlike prompt:', error);
      }
    },
    [unlikePrompt]
  );

  const handleCopy = useCallback(
    async (promptId: string) => {
      try {
        await copyPrompt(promptId);
      } catch (error) {
        console.error('Failed to track copy:', error);
      }
    },
    [copyPrompt]
  );

  const handlePin = useCallback(
    async (promptId: string) => {
      try {
        await pinPrompt(promptId);
      } catch (error) {
        console.error('Failed to pin prompt:', error);
      }
    },
    [pinPrompt]
  );

  const handleUnpin = useCallback(
    async (promptId: string) => {
      try {
        await unpinPrompt(promptId);
      } catch (error) {
        console.error('Failed to unpin prompt:', error);
      }
    },
    [unpinPrompt]
  );

  const handleDelete = useCallback(
    async (promptId: string) => {
      if (window.confirm('Are you sure you want to delete this prompt?')) {
        try {
          await deletePrompt(promptId);
        } catch (error) {
          console.error('Failed to delete prompt:', error);
        }
      }
    },
    [deletePrompt]
  );

  return (
    <div className="space-y-6" data-testid="community-prompts">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold text-white">Community Prompts</h3>
          <p className="text-sm text-comqute-muted">{total} prompts shared for this model</p>
        </div>
        <Button
          variant="primary"
          onClick={() => setIsSubmitModalOpen(true)}
          data-testid="community-prompts-share-btn"
        >
          Share Your Prompt
        </Button>
      </div>

      {/* Filters */}
      <div className="bg-comqute-dark rounded-xl p-4">
        <div className="flex flex-wrap gap-4">
          {/* Search */}
          <div className="flex gap-2 flex-1 min-w-[200px]">
            <input
              type="text"
              value={localQuery}
              onChange={(e) => setLocalQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              placeholder="Search prompts..."
              className="flex-1 bg-comqute-darker border border-comqute-border rounded px-3 py-2 text-sm text-white"
              data-testid="community-prompts-search-input"
            />
            <Button
              size="sm"
              variant="secondary"
              onClick={handleSearch}
              data-testid="community-prompts-search-btn"
            >
              Search
            </Button>
          </div>

          {/* Sort */}
          <div className="flex items-center gap-2">
            <label className="text-xs text-comqute-muted">Sort:</label>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as PromptSortBy)}
              className="bg-comqute-darker border border-comqute-border rounded px-3 py-2 text-sm text-white"
              data-testid="community-prompts-sort-select"
            >
              {PROMPT_SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          {/* View toggle */}
          <div className="flex gap-1">
            <Button
              size="sm"
              variant={viewMode === 'grid' ? 'secondary' : 'ghost'}
              onClick={() => setViewMode('grid')}
              data-testid="community-prompts-grid-view-btn"
            >
              Grid
            </Button>
            <Button
              size="sm"
              variant={viewMode === 'list' ? 'secondary' : 'ghost'}
              onClick={() => setViewMode('list')}
              data-testid="community-prompts-list-view-btn"
            >
              List
            </Button>
          </div>

          {/* NSFW filter */}
          <label className="flex items-center gap-2 text-sm text-comqute-text cursor-pointer">
            <input
              type="checkbox"
              checked={filters.hideNsfw !== false}
              onChange={(e) => setFilters({ ...filters, hideNsfw: e.target.checked })}
              className="rounded"
              data-testid="community-prompts-nsfw-checkbox"
            />
            Hide NSFW
          </label>

          {/* Pinned filter */}
          <label className="flex items-center gap-2 text-sm text-comqute-text cursor-pointer">
            <input
              type="checkbox"
              checked={filters.onlyPinned || false}
              onChange={(e) =>
                setFilters({ ...filters, onlyPinned: e.target.checked || undefined })
              }
              className="rounded"
              data-testid="community-prompts-pinned-checkbox"
            />
            Pinned Only
          </label>
        </div>
      </div>

      {/* Loading */}
      {isLoading && prompts.length === 0 ? (
        <div className="flex items-center justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : error ? (
        <Card>
          <CardContent className="text-center py-12">
            <p className="text-red-400 mb-4">{error}</p>
            <Button
              variant="secondary"
              onClick={() => fetchPrompts(modelId)}
              data-testid="community-prompts-retry-btn"
            >
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : prompts.length === 0 ? (
        <Card>
          <CardContent className="text-center py-12">
            <div className="text-4xl mb-4">📝</div>
            <h3 className="text-white font-semibold mb-2">No prompts yet</h3>
            <p className="text-comqute-muted mb-4">
              Be the first to share a prompt that works well with this model!
            </p>
            <Button
              variant="primary"
              onClick={() => setIsSubmitModalOpen(true)}
              data-testid="community-prompts-first-share-btn"
            >
              Share First Prompt
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Pinned prompts section */}
          {pinnedPrompts.length > 0 && !filters.onlyPinned && (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <span className="text-yellow-400">📌</span>
                <h4 className="text-white font-medium">Creator Recommended</h4>
              </div>
              <div className={cn(viewMode === 'grid' ? 'grid grid-cols-2 gap-4' : 'space-y-3')}>
                {pinnedPrompts.map((prompt) => (
                  <PromptCard
                    key={prompt.id}
                    prompt={prompt}
                    isLiked={likedPromptIds.has(prompt.id)}
                    isOwner={isModelOwner}
                    onLike={handleLike}
                    onUnlike={handleUnlike}
                    onCopy={handleCopy}
                    onPin={handlePin}
                    onUnpin={handleUnpin}
                    onDelete={handleDelete}
                    onSelect={setSelectedPrompt}
                    compact={viewMode === 'list'}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Regular prompts */}
          <div className="space-y-4">
            {pinnedPrompts.length > 0 && !filters.onlyPinned && (
              <h4 className="text-white font-medium">All Prompts</h4>
            )}
            <div className={cn(viewMode === 'grid' ? 'grid grid-cols-2 gap-4' : 'space-y-3')}>
              {(filters.onlyPinned ? pinnedPrompts : unpinnedPrompts).map((prompt) => (
                <PromptCard
                  key={prompt.id}
                  prompt={prompt}
                  isLiked={likedPromptIds.has(prompt.id)}
                  isOwner={isModelOwner}
                  onLike={handleLike}
                  onUnlike={handleUnlike}
                  onCopy={handleCopy}
                  onPin={handlePin}
                  onUnpin={handleUnpin}
                  onDelete={handleDelete}
                  onSelect={setSelectedPrompt}
                  compact={viewMode === 'list'}
                />
              ))}
            </div>
          </div>

          {/* Pagination */}
          {(page > 1 || hasMore) && (
            <div className="flex justify-center gap-4 mt-6">
              <Button
                variant="secondary"
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
                data-testid="community-prompts-prev-btn"
              >
                Previous
              </Button>
              <span className="text-comqute-muted flex items-center">Page {page}</span>
              <Button
                variant="secondary"
                disabled={!hasMore}
                onClick={() => setPage(page + 1)}
                data-testid="community-prompts-next-btn"
              >
                Next
              </Button>
            </div>
          )}
        </>
      )}

      {/* Submit Modal */}
      <SubmitPromptModal
        modelId={modelId}
        modelName={modelName}
        isOpen={isSubmitModalOpen}
        isLoading={isSubmitting}
        onClose={() => setIsSubmitModalOpen(false)}
        onSubmit={handleSubmit}
      />

      {/* Prompt Detail Modal */}
      <AnimatePresence>
        {selectedPrompt && (
          <PromptDetailModal
            prompt={selectedPrompt}
            isLiked={likedPromptIds.has(selectedPrompt.id)}
            isOwner={isModelOwner}
            onClose={() => setSelectedPrompt(null)}
            onLike={handleLike}
            onUnlike={handleUnlike}
            onCopy={handleCopy}
            onPin={handlePin}
            onUnpin={handleUnpin}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

// Prompt Detail Modal component
interface PromptDetailModalProps {
  prompt: PromptTemplate;
  isLiked: boolean;
  isOwner: boolean;
  onClose: () => void;
  onLike: (promptId: string) => void;
  onUnlike: (promptId: string) => void;
  onCopy: (promptId: string) => void;
  onPin: (promptId: string) => void;
  onUnpin: (promptId: string) => void;
}

function PromptDetailModal({
  prompt,
  isLiked,
  isOwner,
  onClose,
  onLike,
  onUnlike,
  onCopy,
  onPin,
  onUnpin,
}: PromptDetailModalProps) {
  const [isCopied, setIsCopied] = useState(false);

  const handleCopyToClipboard = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(prompt.prompt);
      setIsCopied(true);
      onCopy(prompt.id);
      setTimeout(() => setIsCopied(false), 2000);
    } catch (error) {
      console.error('Failed to copy:', error);
    }
  }, [prompt.prompt, prompt.id, onCopy]);

  const handleLikeToggle = useCallback(() => {
    if (isLiked) {
      onUnlike(prompt.id);
    } else {
      onLike(prompt.id);
    }
  }, [isLiked, prompt.id, onLike, onUnlike]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
      data-testid="prompt-detail-modal-overlay"
    >
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.95, opacity: 0 }}
        className="bg-comqute-dark border border-comqute-border rounded-xl w-full max-w-3xl max-h-[90vh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        data-testid="prompt-detail-modal"
      >
        {/* Header */}
        <div className="p-6 border-b border-comqute-border">
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold text-white">{prompt.title}</h2>
                {prompt.isPinned && <span className="text-yellow-400">📌</span>}
                {prompt.isNsfw && (
                  <span className="text-xs bg-red-900/50 text-red-400 px-1.5 py-0.5 rounded">
                    NSFW
                  </span>
                )}
              </div>
              {prompt.description && (
                <p className="text-comqute-muted mt-1">{prompt.description}</p>
              )}
            </div>
            <button
              onClick={onClose}
              className="text-comqute-muted hover:text-white transition-colors"
              data-testid="prompt-detail-close-btn"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto max-h-[calc(90vh-200px)]">
          {/* Outputs grid */}
          {prompt.outputs.length > 0 && (
            <div className="mb-6">
              <h4 className="text-sm font-medium text-white mb-3">Generated Outputs</h4>
              <div className="grid grid-cols-3 gap-2">
                {prompt.outputs.map((output) => (
                  <div
                    key={output.id}
                    className="aspect-square rounded-lg bg-comqute-darker overflow-hidden"
                    data-testid={`prompt-detail-output-${output.id}`}
                  >
                    <div className="w-full h-full flex items-center justify-center text-2xl text-comqute-muted">
                      🖼️
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Prompt */}
          <div className="mb-4">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-sm font-medium text-white">Prompt</h4>
              <Button
                size="sm"
                variant={isCopied ? 'primary' : 'secondary'}
                onClick={handleCopyToClipboard}
                data-testid="prompt-detail-copy-btn"
              >
                {isCopied ? 'Copied!' : 'Copy'}
              </Button>
            </div>
            <div className="bg-comqute-darker rounded-lg p-4">
              <code className="text-sm text-comqute-text font-mono whitespace-pre-wrap break-words">
                {prompt.prompt}
              </code>
            </div>
          </div>

          {/* Negative prompt */}
          {prompt.negativePrompt && (
            <div className="mb-4">
              <h4 className="text-sm font-medium text-white mb-2">Negative Prompt</h4>
              <div className="bg-comqute-darker rounded-lg p-4">
                <code className="text-sm text-red-400 font-mono whitespace-pre-wrap break-words">
                  {prompt.negativePrompt}
                </code>
              </div>
            </div>
          )}

          {/* Generation params */}
          {prompt.outputs[0]?.generationParams && (
            <div className="mb-4">
              <h4 className="text-sm font-medium text-white mb-2">Generation Parameters</h4>
              <div className="bg-comqute-darker rounded-lg p-4 flex flex-wrap gap-4 text-sm">
                {prompt.outputs[0].generationParams.steps && (
                  <div>
                    <span className="text-comqute-muted">Steps:</span>
                    <span className="text-white ml-2">
                      {prompt.outputs[0].generationParams.steps}
                    </span>
                  </div>
                )}
                {prompt.outputs[0].generationParams.cfgScale && (
                  <div>
                    <span className="text-comqute-muted">CFG Scale:</span>
                    <span className="text-white ml-2">
                      {prompt.outputs[0].generationParams.cfgScale}
                    </span>
                  </div>
                )}
                {prompt.outputs[0].generationParams.sampler && (
                  <div>
                    <span className="text-comqute-muted">Sampler:</span>
                    <span className="text-white ml-2">
                      {prompt.outputs[0].generationParams.sampler}
                    </span>
                  </div>
                )}
                {prompt.outputs[0].generationParams.seed && (
                  <div>
                    <span className="text-comqute-muted">Seed:</span>
                    <span className="text-white ml-2 font-mono">
                      {prompt.outputs[0].generationParams.seed}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Tags */}
          {prompt.tags.length > 0 && (
            <div className="mb-4">
              <h4 className="text-sm font-medium text-white mb-2">Tags</h4>
              <div className="flex flex-wrap gap-2">
                {prompt.tags.map((tag) => (
                  <span
                    key={tag}
                    className="text-xs bg-comqute-darker px-2 py-1 rounded text-comqute-text"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Author */}
          <div className="flex items-center gap-3 p-4 bg-comqute-darker rounded-lg">
            <div className="w-10 h-10 rounded-full bg-comqute-dark flex items-center justify-center text-lg">
              {prompt.author.avatarUrl ? (
                <span>👤</span>
              ) : (
                <span className="text-comqute-muted">
                  {prompt.author.name.charAt(0).toUpperCase()}
                </span>
              )}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-white font-medium">{prompt.author.name}</span>
                {prompt.author.isVerified && (
                  <span className="text-cyan-400 text-xs">✓ Verified</span>
                )}
              </div>
              <span className="text-xs text-comqute-muted">
                {new Date(prompt.createdAt).toLocaleDateString()}
              </span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-6 border-t border-comqute-border flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button
              onClick={handleLikeToggle}
              className={cn(
                'flex items-center gap-2 transition-colors',
                isLiked ? 'text-red-400' : 'text-comqute-muted hover:text-red-400'
              )}
              data-testid="prompt-detail-like-btn"
            >
              {isLiked ? '❤️' : '🤍'} {prompt.stats.likes} likes
            </button>
            <span className="text-comqute-muted">📋 {prompt.stats.copies} copies</span>
            <span className="text-comqute-muted">🎨 {prompt.stats.generations} generations</span>
            {prompt.stats.ratingCount > 0 && (
              <span className="text-yellow-400">
                {prompt.stats.averageRating.toFixed(1)} ⭐ ({prompt.stats.ratingCount})
              </span>
            )}
          </div>
          <div className="flex gap-2">
            {isOwner && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => (prompt.isPinned ? onUnpin(prompt.id) : onPin(prompt.id))}
                data-testid="prompt-detail-pin-btn"
              >
                {prompt.isPinned ? 'Unpin' : 'Pin'}
              </Button>
            )}
            <Button variant="secondary" onClick={onClose} data-testid="prompt-detail-close-btn-2">
              Close
            </Button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
