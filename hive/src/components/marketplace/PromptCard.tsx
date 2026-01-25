import { useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import {
  type PromptTemplate,
  formatPromptLikes,
  formatPromptCopies,
} from '@/types/prompt-templates';

interface PromptCardProps {
  prompt: PromptTemplate;
  isLiked?: boolean;
  isOwner?: boolean;
  onLike?: (promptId: string) => void;
  onUnlike?: (promptId: string) => void;
  onCopy?: (promptId: string) => void;
  onPin?: (promptId: string) => void;
  onUnpin?: (promptId: string) => void;
  onDelete?: (promptId: string) => void;
  onSelect?: (prompt: PromptTemplate) => void;
  compact?: boolean;
}

export function PromptCard({
  prompt,
  isLiked = false,
  isOwner = false,
  onLike,
  onUnlike,
  onCopy,
  onPin,
  onUnpin,
  onDelete,
  onSelect,
  compact = false,
}: PromptCardProps) {
  const [isCopied, setIsCopied] = useState(false);
  const [showFullPrompt, setShowFullPrompt] = useState(false);

  const handleCopyToClipboard = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(prompt.prompt);
      setIsCopied(true);
      onCopy?.(prompt.id);
      setTimeout(() => setIsCopied(false), 2000);
    } catch (error) {
      console.error('Failed to copy prompt:', error);
    }
  }, [prompt.prompt, prompt.id, onCopy]);

  const handleLikeToggle = useCallback(() => {
    if (isLiked) {
      onUnlike?.(prompt.id);
    } else {
      onLike?.(prompt.id);
    }
  }, [isLiked, prompt.id, onLike, onUnlike]);

  const truncatedPrompt =
    prompt.prompt.length > 150 ? prompt.prompt.slice(0, 150) + '...' : prompt.prompt;

  if (compact) {
    return (
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
        <Card
          variant="default"
          interactive
          onClick={() => onSelect?.(prompt)}
          className="hover:border-cyan-500/30"
          data-testid={`prompt-card-${prompt.id}`}
        >
          <div className="flex items-center gap-4">
            {/* Output thumbnail */}
            {prompt.outputs.length > 0 && (
              <div
                className="w-12 h-12 rounded-lg bg-comqute-darker flex-shrink-0 overflow-hidden"
                data-testid={`prompt-thumbnail-${prompt.id}`}
              >
                <div className="w-full h-full flex items-center justify-center text-lg text-comqute-muted">
                  🖼️
                </div>
              </div>
            )}

            {/* Prompt info */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <h4
                  className="text-white font-medium truncate"
                  data-testid={`prompt-title-${prompt.id}`}
                >
                  {prompt.title}
                </h4>
                {prompt.isPinned && (
                  <span
                    className="text-yellow-400 text-xs"
                    title="Pinned by creator"
                    data-testid={`prompt-pinned-badge-${prompt.id}`}
                  >
                    📌
                  </span>
                )}
                {prompt.author.isVerified && (
                  <span
                    className="text-cyan-400 text-xs"
                    title="Verified Creator"
                    data-testid={`prompt-verified-badge-${prompt.id}`}
                  >
                    ✓
                  </span>
                )}
              </div>
              <p className="text-comqute-muted text-sm truncate">{truncatedPrompt}</p>
            </div>

            {/* Stats */}
            <div className="flex items-center gap-4 text-sm flex-shrink-0">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleLikeToggle();
                }}
                className={cn(
                  'flex items-center gap-1 transition-colors',
                  isLiked ? 'text-red-400' : 'text-comqute-muted hover:text-red-400'
                )}
                data-testid={`prompt-like-btn-${prompt.id}`}
              >
                {isLiked ? '❤️' : '🤍'} {formatPromptLikes(prompt.stats.likes)}
              </button>
              <span className="text-comqute-muted">
                📋 {formatPromptCopies(prompt.stats.copies)}
              </span>
            </div>

            {/* Copy button */}
            <Button
              size="sm"
              variant={isCopied ? 'primary' : 'secondary'}
              onClick={(e) => {
                e.stopPropagation();
                handleCopyToClipboard();
              }}
              data-testid={`prompt-copy-btn-${prompt.id}`}
            >
              {isCopied ? 'Copied!' : 'Copy'}
            </Button>
          </div>
        </Card>
      </motion.div>
    );
  }

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
      <Card
        variant="elevated"
        className="overflow-hidden hover:border-cyan-500/30 transition-all duration-300"
        data-testid={`prompt-card-${prompt.id}`}
      >
        {/* Output images grid */}
        {prompt.outputs.length > 0 && (
          <div
            className={cn(
              'grid gap-1 -mx-4 -mt-4 mb-4 bg-comqute-darker',
              prompt.outputs.length === 1
                ? 'grid-cols-1'
                : prompt.outputs.length === 2
                  ? 'grid-cols-2'
                  : 'grid-cols-2'
            )}
          >
            {prompt.outputs.slice(0, 4).map((output, index) => (
              <div
                key={output.id}
                className={cn(
                  'relative aspect-square overflow-hidden cursor-pointer hover:opacity-90 transition-opacity',
                  prompt.outputs.length === 1 && 'aspect-video',
                  prompt.outputs.length === 3 && index === 0 && 'row-span-2'
                )}
                onClick={() => onSelect?.(prompt)}
                data-testid={`prompt-output-${output.id}`}
              >
                <div className="w-full h-full flex items-center justify-center text-3xl text-comqute-muted bg-comqute-dark">
                  🖼️
                </div>
              </div>
            ))}
            {prompt.outputs.length > 4 && (
              <div className="absolute bottom-2 right-2 bg-black/70 px-2 py-1 rounded text-xs text-white">
                +{prompt.outputs.length - 4} more
              </div>
            )}
          </div>
        )}

        {/* Header */}
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <h3
                className="text-white font-semibold truncate cursor-pointer hover:text-cyan-400 transition-colors"
                onClick={() => onSelect?.(prompt)}
                data-testid={`prompt-title-${prompt.id}`}
              >
                {prompt.title}
              </h3>
              {prompt.isPinned && (
                <span
                  className="text-yellow-400 text-sm"
                  title="Pinned by creator"
                  data-testid={`prompt-pinned-badge-${prompt.id}`}
                >
                  📌
                </span>
              )}
              {prompt.isNsfw && (
                <span className="text-xs bg-red-900/50 text-red-400 px-1.5 py-0.5 rounded">
                  NSFW
                </span>
              )}
            </div>
            {prompt.description && (
              <p className="text-comqute-muted text-sm line-clamp-2">{prompt.description}</p>
            )}
          </div>
        </div>

        {/* Prompt text */}
        <div
          className="bg-comqute-darker rounded-lg p-3 mb-4 cursor-pointer group"
          onClick={() => setShowFullPrompt(!showFullPrompt)}
          data-testid={`prompt-text-${prompt.id}`}
        >
          <div className="flex items-start justify-between gap-2">
            <code className="text-xs text-comqute-text font-mono break-words">
              {showFullPrompt ? prompt.prompt : truncatedPrompt}
            </code>
            {prompt.prompt.length > 150 && (
              <span className="text-xs text-cyan-400 flex-shrink-0">
                {showFullPrompt ? 'Less' : 'More'}
              </span>
            )}
          </div>
          {prompt.negativePrompt && (
            <div className="mt-2 pt-2 border-t border-comqute-border">
              <span className="text-xs text-red-400 font-medium">Negative: </span>
              <code className="text-xs text-comqute-muted font-mono">
                {prompt.negativePrompt.length > 80 && !showFullPrompt
                  ? prompt.negativePrompt.slice(0, 80) + '...'
                  : prompt.negativePrompt}
              </code>
            </div>
          )}
        </div>

        {/* Tags */}
        {prompt.tags.length > 0 && (
          <div className="flex flex-wrap gap-1 mb-4">
            {prompt.tags.slice(0, 5).map((tag) => (
              <span
                key={tag}
                className="text-xs bg-comqute-darker px-2 py-0.5 rounded text-comqute-muted"
              >
                #{tag}
              </span>
            ))}
            {prompt.tags.length > 5 && (
              <span className="text-xs text-comqute-muted">+{prompt.tags.length - 5}</span>
            )}
          </div>
        )}

        {/* Author */}
        <div
          className="flex items-center gap-2 mb-4 pb-4 border-b border-hive-border"
          data-testid={`prompt-author-${prompt.id}`}
        >
          <div className="w-6 h-6 rounded-full bg-comqute-darker flex items-center justify-center text-xs">
            {prompt.author.avatarUrl ? (
              <span className="text-comqute-muted">👤</span>
            ) : (
              <span className="text-comqute-muted">
                {prompt.author.name.charAt(0).toUpperCase()}
              </span>
            )}
          </div>
          <span className="text-sm text-comqute-text">{prompt.author.name}</span>
          {prompt.author.isVerified && <span className="text-cyan-400 text-xs">✓ Verified</span>}
        </div>

        {/* Stats row */}
        <div className="flex items-center justify-between mb-4 text-sm">
          <div className="flex items-center gap-4">
            <button
              onClick={handleLikeToggle}
              className={cn(
                'flex items-center gap-1 transition-colors',
                isLiked ? 'text-red-400' : 'text-comqute-muted hover:text-red-400'
              )}
              data-testid={`prompt-like-btn-${prompt.id}`}
            >
              {isLiked ? '❤️' : '🤍'} {formatPromptLikes(prompt.stats.likes)}
            </button>
            <span className="text-comqute-muted flex items-center gap-1">
              📋 {formatPromptCopies(prompt.stats.copies)} copies
            </span>
            <span className="text-comqute-muted flex items-center gap-1">
              🎨 {prompt.stats.generations.toLocaleString()} gens
            </span>
          </div>
          {prompt.stats.ratingCount > 0 && (
            <span className="text-yellow-400">
              {prompt.stats.averageRating.toFixed(1)} ⭐ ({prompt.stats.ratingCount})
            </span>
          )}
        </div>

        {/* Actions */}
        <div className="flex gap-2">
          <Button
            size="sm"
            variant={isCopied ? 'primary' : 'secondary'}
            className="flex-1"
            onClick={handleCopyToClipboard}
            data-testid={`prompt-copy-btn-${prompt.id}`}
          >
            {isCopied ? 'Copied!' : 'Copy Prompt'}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onSelect?.(prompt)}
            data-testid={`prompt-details-btn-${prompt.id}`}
          >
            Details
          </Button>
          {isOwner && (
            <>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => (prompt.isPinned ? onUnpin?.(prompt.id) : onPin?.(prompt.id))}
                data-testid={`prompt-pin-btn-${prompt.id}`}
              >
                {prompt.isPinned ? 'Unpin' : 'Pin'}
              </Button>
              <Button
                size="sm"
                variant="danger"
                onClick={() => onDelete?.(prompt.id)}
                data-testid={`prompt-delete-btn-${prompt.id}`}
              >
                Delete
              </Button>
            </>
          )}
        </div>
      </Card>
    </motion.div>
  );
}
