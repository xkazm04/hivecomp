import { create } from 'zustand';
import type { ActivityItem, NewActivityItem } from '@/types/activity';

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
    set((state) => ({
      activities: [
        {
          id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
          timestamp: Date.now(),
          ...activity,
        },
        ...state.activities,
      ].slice(0, state.maxItems),
    })),

  clearActivities: () => set({ activities: [] }),
}));
