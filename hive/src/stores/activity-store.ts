import { create } from 'zustand';
import type { ActivityItem, NewActivityItem } from '@/types/activity';

// Monotonic counter used to break ties when two activities land in the same
// millisecond. Sorting only by timestamp lets equal-ts entries swap places
// across renders or rehydration, producing visible re-shuffling in the feed.
let sequenceCounter = 0;

export function nextActivitySeq(): number {
  sequenceCounter += 1;
  return sequenceCounter;
}

function nextSeq(): number {
  return nextActivitySeq();
}

/**
 * Seed the counter from existing items so newly-added activities are always
 * ordered after them. Safe to call multiple times — the counter only moves
 * forward.
 */
export function seedActivitySequence(items: ReadonlyArray<{ seq?: number }>): void {
  for (const item of items) {
    if (typeof item.seq === 'number' && item.seq > sequenceCounter) {
      sequenceCounter = item.seq;
    }
  }
}

function compareActivities(a: ActivityItem, b: ActivityItem): number {
  if (b.timestamp !== a.timestamp) return b.timestamp - a.timestamp;
  return b.seq - a.seq;
}

interface ActivityState {
  activities: ActivityItem[];
  maxItems: number;

  // Actions
  addActivity: (activity: NewActivityItem) => void;
  clearActivities: () => void;
}

export const useActivityStore = create<ActivityState>((set) => ({
  activities: [],
  maxItems: 50,

  addActivity: (activity) =>
    set((state) => {
      const seq = nextSeq();
      const next: ActivityItem = {
        id: `${Date.now()}-${seq}-${Math.random().toString(36).slice(2, 11)}`,
        timestamp: Date.now(),
        seq,
        ...activity,
      };
      const sorted = [next, ...state.activities].sort(compareActivities);
      return { activities: sorted.slice(0, state.maxItems) };
    }),

  clearActivities: () => set({ activities: [] }),
}));
