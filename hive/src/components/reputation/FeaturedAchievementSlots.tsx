import { useMemo, useState, useCallback } from 'react';
import { cn } from '@/lib/cn';
import { AchievementBadge } from './AchievementBadge';
import { MAX_FEATURED_ACHIEVEMENTS } from '@/types/reputation';
import type { Achievement } from '@/types/reputation';

interface FeaturedAchievementSlotsProps {
  /** All unlocked achievements available for pinning. */
  unlockedAchievements: Achievement[];
  /** Currently pinned achievement IDs in display order. */
  featuredIds: string[];
  /** True when the viewer is the profile owner and can rearrange pins. */
  editable?: boolean;
  /** Called when the pin order changes. Backend dedupes and clamps to MAX. */
  onChange?: (ids: string[]) => void;
  /** Optional className passthrough. */
  className?: string;
}

const DRAG_MIME = 'application/x-hive-achievement-id';

/**
 * Hero row of pinned achievements at the top of a public profile.
 *
 * - Renders up to MAX_FEATURED_ACHIEVEMENTS slots (Steam/Xbox style).
 * - When `editable`, accepts drops from the achievement grid below and lets
 *   pinned badges be reordered or removed.
 * - Backend pre-fills with rarity-based auto-suggestions, so newcomers with
 *   a single rare badge get a flattering hero row instead of empty slots.
 */
export function FeaturedAchievementSlots({
  unlockedAchievements,
  featuredIds,
  editable = false,
  onChange,
  className,
}: FeaturedAchievementSlotsProps) {
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const byId = useMemo(() => {
    const map = new Map<string, Achievement>();
    for (const a of unlockedAchievements) map.set(a.id, a);
    return map;
  }, [unlockedAchievements]);

  // Resolve IDs → achievements, filtering out any that are no longer unlocked.
  const pinned = useMemo(
    () =>
      featuredIds
        .map((id) => byId.get(id))
        .filter((a): a is Achievement => a !== undefined)
        .slice(0, MAX_FEATURED_ACHIEVEMENTS),
    [featuredIds, byId]
  );

  const slotCount = Math.max(3, Math.min(MAX_FEATURED_ACHIEVEMENTS, pinned.length || 3));

  const commit = useCallback(
    (next: string[]) => {
      // Dedupe + clamp client-side too so optimistic UI doesn't desync from backend.
      const seen = new Set<string>();
      const cleaned: string[] = [];
      for (const id of next) {
        if (!seen.has(id) && byId.has(id)) {
          seen.add(id);
          cleaned.push(id);
          if (cleaned.length >= MAX_FEATURED_ACHIEVEMENTS) break;
        }
      }
      onChange?.(cleaned);
    },
    [byId, onChange]
  );

  const handleDragStart = useCallback(
    (id: string) => (e: React.DragEvent<HTMLDivElement>) => {
      e.dataTransfer.setData(DRAG_MIME, id);
      e.dataTransfer.effectAllowed = 'move';
    },
    []
  );

  const handleDragOver = useCallback(
    (index: number) => (e: React.DragEvent<HTMLDivElement>) => {
      if (!editable) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      setDragOverIndex(index);
    },
    [editable]
  );

  const handleDrop = useCallback(
    (index: number) => (e: React.DragEvent<HTMLDivElement>) => {
      if (!editable) return;
      e.preventDefault();
      setDragOverIndex(null);
      const id = e.dataTransfer.getData(DRAG_MIME);
      if (!id || !byId.has(id)) return;

      const current = pinned.map((a) => a.id);
      const existingIdx = current.indexOf(id);
      if (existingIdx === index) return;

      // Remove from old position if it was already pinned, then insert at target.
      if (existingIdx >= 0) current.splice(existingIdx, 1);
      const clampedIndex = Math.min(index, current.length);
      current.splice(clampedIndex, 0, id);
      commit(current);
    },
    [editable, byId, pinned, commit]
  );

  const handleUnpin = useCallback(
    (id: string) => {
      if (!editable) return;
      commit(pinned.map((a) => a.id).filter((pid) => pid !== id));
    },
    [editable, pinned, commit]
  );

  return (
    <div
      className={cn('space-y-1.5', className)}
      data-testid="featured-achievement-slots"
      role="region"
      aria-label="Featured achievements"
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-gray-400">
          Featured {pinned.length > 0 && `(${pinned.length}/${MAX_FEATURED_ACHIEVEMENTS})`}
        </span>
        {editable && (
          <span className="text-[10px] text-gray-600">Drag badges here to pin</span>
        )}
      </div>

      <div className="grid grid-cols-5 gap-2">
        {Array.from({ length: slotCount }).map((_, index) => {
          const a = pinned[index];
          const isDragOver = dragOverIndex === index;
          return (
            <div
              key={a?.id ?? `slot-${index}`}
              className={cn(
                'aspect-square rounded-lg border-2 border-dashed flex items-center justify-center transition-colors p-1',
                a
                  ? 'border-transparent bg-gradient-to-br from-comqute-surface/60 to-comqute-darker/60'
                  : 'border-comqute-border/60 bg-comqute-surface/30',
                isDragOver && 'border-comqute-fuchsia/70 bg-comqute-fuchsia/10'
              )}
              onDragOver={handleDragOver(index)}
              onDragLeave={() => setDragOverIndex(null)}
              onDrop={handleDrop(index)}
              data-testid={`featured-slot-${index}`}
            >
              {a ? (
                <div className="relative">
                  <AchievementBadge
                    achievement={a}
                    size="md"
                    isPinned
                    showRarity
                    draggable={editable}
                    onDragStart={handleDragStart(a.id)}
                  />
                  {editable && (
                    <button
                      type="button"
                      onClick={() => handleUnpin(a.id)}
                      className="absolute -top-1 -left-1 w-4 h-4 rounded-full bg-comqute-darker border border-comqute-border text-gray-400 hover:text-red-400 hover:border-red-500/50 flex items-center justify-center text-[10px]"
                      aria-label={`Unpin ${a.name}`}
                      data-testid={`featured-unpin-${a.id}`}
                    >
                      ×
                    </button>
                  )}
                </div>
              ) : (
                <svg
                  className="w-5 h-5 text-comqute-border"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M12 2 8 6h2v6H6l-2 4h7v6h2v-6h7l-2-4h-4V6h2z" />
                </svg>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Drag MIME type used when transferring achievement IDs to a slot. */
export const FEATURED_DRAG_MIME = DRAG_MIME;
