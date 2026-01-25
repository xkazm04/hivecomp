/**
 * @deprecated This store is deprecated. Use `useUISettingsStore` from '@/stores/ui-settings-store' instead.
 * This file will be removed in a future version.
 *
 * Migration:
 * ```typescript
 * // Old usage:
 * import { useSettingsStore, SettingsSection } from '@/stores/settings-store';
 *
 * // New usage:
 * import { useUISettingsStore, useSettingsPanelState } from '@/stores/ui-settings-store';
 * import type { SettingsSection, NotifyPreferences, ElectricitySettings } from '@/types/config';
 * ```
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/** @deprecated Use SettingsSection from '@/types/config' instead */
export type SettingsSection = 'models' | 'testing' | 'general' | 'display' | 'network' | 'about';

/** @deprecated Use NotifyPreferences from '@/types/config' instead */
interface NotifyPreferences {
  general: boolean;
  network: boolean;
}

/**
 * @deprecated Use ElectricitySettings from '@/types/config' instead
 * Electricity cost settings for profitability calculations
 */
interface ElectricitySettings {
  /** User's electricity rate in cents per kWh */
  rateCentsPerKwh: number;
  /** Whether the user has manually set their electricity rate */
  isCustomRate: boolean;
}

interface SettingsState {
  isOpen: boolean;
  currentSection: SettingsSection;
  notifyWhenAvailable: NotifyPreferences;
  electricity: ElectricitySettings;

  // Actions
  openSettings: (section?: SettingsSection) => void;
  closeSettings: () => void;
  setSection: (section: SettingsSection) => void;
  setNotifyPreference: (section: keyof NotifyPreferences, value: boolean) => void;
  setElectricityRate: (rateCentsPerKwh: number) => void;
}

/** Default US average electricity rate in cents per kWh (approximately $0.12/kWh) */
const DEFAULT_ELECTRICITY_RATE_CENTS = 12;

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      isOpen: false,
      currentSection: 'models',
      notifyWhenAvailable: {
        general: false,
        network: false,
      },
      electricity: {
        rateCentsPerKwh: DEFAULT_ELECTRICITY_RATE_CENTS,
        isCustomRate: false,
      },

      openSettings: (section = 'models') => set({ isOpen: true, currentSection: section }),
      closeSettings: () => set({ isOpen: false }),
      setSection: (section) => set({ currentSection: section }),
      setNotifyPreference: (section, value) =>
        set((state) => ({
          notifyWhenAvailable: {
            ...state.notifyWhenAvailable,
            [section]: value,
          },
        })),
      setElectricityRate: (rateCentsPerKwh) =>
        set({
          electricity: {
            rateCentsPerKwh,
            isCustomRate: true,
          },
        }),
    }),
    {
      name: 'settings-storage',
      partialize: (state) => ({
        notifyWhenAvailable: state.notifyWhenAvailable,
        electricity: state.electricity,
      }),
    }
  )
);
