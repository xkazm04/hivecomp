/**
 * @deprecated This store is deprecated. Use `useUISettingsStore` from '@/stores/ui-settings-store' instead.
 * This file will be removed in a future version.
 *
 * Migration:
 * ```typescript
 * // Old usage:
 * import { useDisplayStore } from '@/stores/display-store';
 *
 * // New usage:
 * import { useUISettingsStore, useDisplaySettings } from '@/stores/ui-settings-store';
 * ```
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

interface DisplayState {
  showPanelConnections: boolean;
  // Beginner mode - default true for new users, shows simplified dashboard
  isBeginnerMode: boolean;
  // Tracks if user has ever toggled beginner mode (to know if they're a new user)
  hasSeenBeginnerMode: boolean;

  // Actions
  setShowPanelConnections: (show: boolean) => void;
  togglePanelConnections: () => void;
  setBeginnerMode: (enabled: boolean) => void;
  toggleBeginnerMode: () => void;
}

export const useDisplayStore = create<DisplayState>()(
  persist(
    (set) => ({
      showPanelConnections: false,
      isBeginnerMode: true, // Default to beginner mode for new users
      hasSeenBeginnerMode: false,

      setShowPanelConnections: (show) => set({ showPanelConnections: show }),
      togglePanelConnections: () =>
        set((state) => ({ showPanelConnections: !state.showPanelConnections })),
      setBeginnerMode: (enabled) => set({ isBeginnerMode: enabled, hasSeenBeginnerMode: true }),
      toggleBeginnerMode: () =>
        set((state) => ({
          isBeginnerMode: !state.isBeginnerMode,
          hasSeenBeginnerMode: true,
        })),
    }),
    {
      name: 'comqute-display-preferences',
      storage: createJSONStorage(() => localStorage),
    }
  )
);
