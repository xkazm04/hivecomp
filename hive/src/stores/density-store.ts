/**
 * @deprecated This store is deprecated. Use `useUISettingsStore` from '@/stores/ui-settings-store' instead.
 * This file will be removed in a future version.
 *
 * Migration:
 * ```typescript
 * // Old usage:
 * import { useDensityStore, DensityMode } from '@/stores/density-store';
 *
 * // New usage:
 * import { useUISettingsStore, useDensitySettings } from '@/stores/ui-settings-store';
 * import type { DensityMode } from '@/types/config';
 * ```
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

/** @deprecated Use DensityMode from '@/types/config' instead */
export type DensityMode = 'compact' | 'comfortable' | 'spacious';

interface DensityState {
  density: DensityMode;

  // Actions
  setDensity: (density: DensityMode) => void;
}

const DENSITY_CLASS_MAP: Record<DensityMode, string> = {
  compact: 'density-compact',
  comfortable: 'density-comfortable',
  spacious: 'density-spacious',
};

// Apply density class to document root
function applyDensityClass(density: DensityMode): void {
  if (typeof document === 'undefined') return;

  const root = document.documentElement;

  // Remove all density classes
  Object.values(DENSITY_CLASS_MAP).forEach((cls) => {
    root.classList.remove(cls);
  });

  // Add the current density class
  root.classList.add(DENSITY_CLASS_MAP[density]);
}

export const useDensityStore = create<DensityState>()(
  persist(
    (set) => ({
      density: 'comfortable',

      setDensity: (density) => {
        applyDensityClass(density);
        set({ density });
      },
    }),
    {
      name: 'comqute-density-preference',
      storage: createJSONStorage(() => localStorage),
    }
  )
);

// Note: Subscription and initialization removed to prevent conflicts with ui-settings-store
// The ui-settings-store handles density class application as it's the consolidated store
// This store is kept for backward compatibility but density is managed by ui-settings-store
