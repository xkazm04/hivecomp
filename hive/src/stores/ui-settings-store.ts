/**
 * Consolidated UI Settings Store
 *
 * This store combines functionality from:
 * - density-store.ts (UI density preferences)
 * - display-store.ts (panel visibility, beginner mode)
 * - settings-store.ts (settings panel, notifications, electricity)
 *
 * @see docs/STORE_MIGRATION_PLAN.md
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { useShallow } from 'zustand/react/shallow';
import type {
  DensityMode,
  ModuleCategory,
  SettingsSection,
  NotifyPreferences,
  ElectricitySettings,
} from '@/types/config';
import { DEFAULT_ELECTRICITY_RATE_CENTS } from '@/types/config';

// ============================================================================
// Density CSS Class Management
// ============================================================================

const DENSITY_CLASS_MAP: Record<DensityMode, string> = {
  compact: 'density-compact',
  comfortable: 'density-comfortable',
  spacious: 'density-spacious',
};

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

// ============================================================================
// Store Interface
// ============================================================================

interface UISettingsState {
  // Density settings (from density-store)
  density: DensityMode;

  // Display settings (from display-store)
  showPanelConnections: boolean;
  isBeginnerMode: boolean;
  hasSeenBeginnerMode: boolean;

  // Dashboard module settings
  activeModule: ModuleCategory;

  // Settings panel state (from settings-store)
  isSettingsOpen: boolean;
  currentSettingsSection: SettingsSection;
  notifyWhenAvailable: NotifyPreferences;
  electricity: ElectricitySettings;

  // Density actions
  setDensity: (density: DensityMode) => void;

  // Display actions
  setShowPanelConnections: (show: boolean) => void;
  togglePanelConnections: () => void;
  setBeginnerMode: (enabled: boolean) => void;
  toggleBeginnerMode: () => void;

  // Module actions
  setActiveModule: (module: ModuleCategory) => void;

  // Settings panel actions
  openSettings: (section?: SettingsSection) => void;
  closeSettings: () => void;
  setSettingsSection: (section: SettingsSection) => void;
  setNotifyPreference: (section: keyof NotifyPreferences, value: boolean) => void;
  setElectricityRate: (rateCentsPerKwh: number) => void;
}

// ============================================================================
// Store Implementation
// ============================================================================

export const useUISettingsStore = create<UISettingsState>()(
  persist(
    (set) => ({
      // Initial state - Density
      density: 'comfortable',

      // Initial state - Display
      showPanelConnections: false,
      isBeginnerMode: true,
      hasSeenBeginnerMode: false,

      // Initial state - Dashboard module
      activeModule: 'service',

      // Initial state - Settings panel
      isSettingsOpen: false,
      currentSettingsSection: 'models',
      notifyWhenAvailable: {
        general: false,
        network: false,
      },
      electricity: {
        rateCentsPerKwh: DEFAULT_ELECTRICITY_RATE_CENTS,
        isCustomRate: false,
      },

      // Density actions
      setDensity: (density) => {
        applyDensityClass(density);
        set({ density });
      },

      // Display actions
      setShowPanelConnections: (show) => set({ showPanelConnections: show }),
      togglePanelConnections: () =>
        set((state) => ({ showPanelConnections: !state.showPanelConnections })),
      setBeginnerMode: (enabled) => set({ isBeginnerMode: enabled, hasSeenBeginnerMode: true }),
      toggleBeginnerMode: () =>
        set((state) => ({
          isBeginnerMode: !state.isBeginnerMode,
          hasSeenBeginnerMode: true,
        })),

      // Module actions
      setActiveModule: (module) => set({ activeModule: module }),

      // Settings panel actions
      openSettings: (section = 'models') =>
        set({ isSettingsOpen: true, currentSettingsSection: section }),
      closeSettings: () => set({ isSettingsOpen: false }),
      setSettingsSection: (section) => set({ currentSettingsSection: section }),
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
      name: 'gpu-hive-ui-settings',
      storage: createJSONStorage(() => localStorage),
      // Only persist user preferences, not UI state like isSettingsOpen
      partialize: (state) => ({
        density: state.density,
        showPanelConnections: state.showPanelConnections,
        isBeginnerMode: state.isBeginnerMode,
        hasSeenBeginnerMode: state.hasSeenBeginnerMode,
        activeModule: state.activeModule,
        notifyWhenAvailable: state.notifyWhenAvailable,
        electricity: state.electricity,
      }),
      // Apply density class after rehydration completes
      onRehydrateStorage: () => (state) => {
        if (state) {
          applyDensityClass(state.density);
        }
      },
    }
  )
);

// ============================================================================
// Initialization
// ============================================================================

// Apply density class on initial load (before rehydration)
if (typeof window !== 'undefined') {
  // Use requestAnimationFrame to avoid sync issues during React render
  requestAnimationFrame(() => {
    const state = useUISettingsStore.getState();
    applyDensityClass(state.density);
  });
}

// ============================================================================
// Selector Hooks (for convenience)
// ============================================================================

/** Get density-related state and actions */
export const useDensitySettings = () =>
  useUISettingsStore(
    useShallow((state) => ({
      density: state.density,
      setDensity: state.setDensity,
    }))
  );

/** Get display-related state and actions */
export const useDisplaySettings = () =>
  useUISettingsStore(
    useShallow((state) => ({
      showPanelConnections: state.showPanelConnections,
      isBeginnerMode: state.isBeginnerMode,
      hasSeenBeginnerMode: state.hasSeenBeginnerMode,
      setShowPanelConnections: state.setShowPanelConnections,
      togglePanelConnections: state.togglePanelConnections,
      setBeginnerMode: state.setBeginnerMode,
      toggleBeginnerMode: state.toggleBeginnerMode,
    }))
  );

/** Get settings panel state and actions */
export const useSettingsPanelState = () =>
  useUISettingsStore(
    useShallow((state) => ({
      isOpen: state.isSettingsOpen,
      currentSection: state.currentSettingsSection,
      notifyWhenAvailable: state.notifyWhenAvailable,
      electricity: state.electricity,
      openSettings: state.openSettings,
      closeSettings: state.closeSettings,
      setSection: state.setSettingsSection,
      setNotifyPreference: state.setNotifyPreference,
      setElectricityRate: state.setElectricityRate,
    }))
  );

/** Get dashboard module state and actions */
export const useModuleSettings = () =>
  useUISettingsStore(
    useShallow((state) => ({
      activeModule: state.activeModule,
      setActiveModule: state.setActiveModule,
    }))
  );
