/**
 * Widget Store
 *
 * Zustand store for widget state management including
 * load states, visibility, and layout configuration.
 */

import { create } from 'zustand';
import type {
  WidgetStore,
  WidgetState,
  WidgetLayout,
  WidgetLoadState,
  WidgetCategory,
  WidgetPriority,
  WidgetRegistration,
} from './types';
import { widgetRegistry } from './registry';
import { createLogger } from '@/lib/logger';

const logger = createLogger('WidgetStore');

/**
 * Default advanced mode layout.
 */
const defaultAdvancedLayout: WidgetLayout = {
  id: 'advanced',
  name: 'Advanced Dashboard',
  columns: 7,
  isBeginnerMode: false,
  widgets: [
    { id: 'job-queue', col: 0, visible: true, prominence: 'primary' },
    { id: 'benchmark', col: 1, visible: true, prominence: 'secondary' },
    { id: 'network-comparison', col: 1, visible: true, prominence: 'tertiary' },
    { id: 'bid-assistant', col: 2, visible: true, prominence: 'secondary' },
    { id: 'market-heatmap', col: 2, visible: true, prominence: 'tertiary' },
    { id: 'opportunity-alerts', col: 2, visible: true, prominence: 'tertiary' },
    { id: 'network-health', col: 3, visible: true, prominence: 'secondary' },
    { id: 'activity-feed', col: 3, visible: true, prominence: 'tertiary' },
    { id: 'optimization-advisor', col: 3, visible: true, prominence: 'tertiary' },
    { id: 'spot-bid', col: 4, visible: true, prominence: 'primary' },
    { id: 'spot-history', col: 4, visible: true, prominence: 'secondary' },
    { id: 'pricing', col: 5, visible: true, prominence: 'secondary' },
    { id: 'smart-scheduler', col: 5, visible: true, prominence: 'tertiary' },
    { id: 'priority-settings', col: 5, visible: true, prominence: 'tertiary' },
    { id: 'earnings', col: 6, visible: true, prominence: 'primary' },
    { id: 'uptime-sla', col: 6, visible: true, prominence: 'secondary' },
    { id: 'reputation', col: 6, visible: true, prominence: 'tertiary' },
    { id: 'gpu-stats', col: 6, visible: true, prominence: 'secondary' },
  ],
};

/**
 * Default beginner mode layout.
 */
const defaultBeginnerLayout: WidgetLayout = {
  id: 'beginner',
  name: 'Beginner Dashboard',
  columns: 3,
  isBeginnerMode: true,
  widgets: [
    { id: 'earnings', col: 0, visible: true, prominence: 'primary' },
    { id: 'gpu-stats', col: 1, visible: true, prominence: 'secondary' },
    { id: 'activity-feed', col: 1, visible: true, prominence: 'tertiary' },
    { id: 'network-health', col: 2, visible: true, prominence: 'secondary' },
  ],
};

/**
 * Create the widget store.
 */
export const useWidgetStore = create<WidgetStore>((set, get) => ({
  // State
  registrations: new Map(),
  states: new Map(),
  currentLayout: null,
  layouts: [defaultAdvancedLayout, defaultBeginnerLayout],

  // Actions
  register: (registration: WidgetRegistration) => {
    const { registrations, states } = get();
    const id = registration.metadata.id;

    // Add to registry singleton
    widgetRegistry.register(registration.metadata, registration.loader);

    // Update local state
    const newRegistrations = new Map(registrations);
    newRegistrations.set(id, registration);

    const newStates = new Map(states);
    newStates.set(id, {
      id,
      loadState: 'pending',
    });

    set({ registrations: newRegistrations, states: newStates });
  },

  unregister: (id: string) => {
    const { registrations, states } = get();

    widgetRegistry.unregister(id);

    const newRegistrations = new Map(registrations);
    newRegistrations.delete(id);

    const newStates = new Map(states);
    newStates.delete(id);

    set({ registrations: newRegistrations, states: newStates });
  },

  getWidget: (id: string) => {
    return get().registrations.get(id) ?? widgetRegistry.get(id);
  },

  getByCategory: (category: WidgetCategory) => {
    return widgetRegistry.getByCategory(category);
  },

  getByPriority: (priority: WidgetPriority) => {
    return widgetRegistry.getByPriority(priority);
  },

  setLoading: (id: string) => {
    const { states } = get();
    const newStates = new Map(states);
    newStates.set(id, {
      id,
      loadState: 'loading' as WidgetLoadState,
      loadStartedAt: Date.now(),
    });
    set({ states: newStates });
  },

  setLoaded: (id: string) => {
    const { states } = get();
    const current = states.get(id);
    const newStates = new Map(states);
    newStates.set(id, {
      id,
      loadState: 'loaded' as WidgetLoadState,
      loadStartedAt: current?.loadStartedAt,
      loadedAt: Date.now(),
    });
    set({ states: newStates });

    const loadTime = current?.loadStartedAt ? Date.now() - current.loadStartedAt : 0;
    logger.debug(`Widget "${id}" loaded in ${loadTime}ms`);
  },

  setError: (id: string, error: string) => {
    const { states } = get();
    const newStates = new Map(states);
    newStates.set(id, {
      id,
      loadState: 'error' as WidgetLoadState,
      error,
    });
    set({ states: newStates });
    logger.error(`Widget "${id}" failed to load:`, error);
  },

  preload: async (id: string) => {
    const { setLoading, setLoaded, setError } = get();

    setLoading(id);
    try {
      await widgetRegistry.preload(id);
      setLoaded(id);
    } catch (error) {
      setError(id, error instanceof Error ? error.message : 'Unknown error');
    }
  },

  preloadByPriority: async (priority: WidgetPriority) => {
    const widgets = widgetRegistry.getByPriority(priority);
    await Promise.all(widgets.map((w) => get().preload(w.metadata.id)));
  },

  setLayout: (layoutId: string) => {
    const { layouts } = get();
    const layout = layouts.find((l) => l.id === layoutId);
    if (layout) {
      set({ currentLayout: layout });
      logger.debug(`Switched to layout: ${layoutId}`);
    } else {
      logger.warn(`Layout not found: ${layoutId}`);
    }
  },

  setWidgetVisible: (id: string, visible: boolean) => {
    const { currentLayout } = get();
    if (!currentLayout) return;

    const newWidgets = currentLayout.widgets.map((w) => (w.id === id ? { ...w, visible } : w));

    set({
      currentLayout: {
        ...currentLayout,
        widgets: newWidgets,
      },
    });
  },
}));

// Selector hooks for performance
export const useWidgetState = (id: string): WidgetState | undefined =>
  useWidgetStore((s) => s.states.get(id));

export const useCurrentLayout = () => useWidgetStore((s) => s.currentLayout);

export const useVisibleWidgets = () =>
  useWidgetStore((s) => s.currentLayout?.widgets.filter((w) => w.visible) ?? []);

export const useWidgetLoadStates = () => {
  const states = useWidgetStore((s) => s.states);
  return {
    pending: Array.from(states.values()).filter((s) => s.loadState === 'pending').length,
    loading: Array.from(states.values()).filter((s) => s.loadState === 'loading').length,
    loaded: Array.from(states.values()).filter((s) => s.loadState === 'loaded').length,
    error: Array.from(states.values()).filter((s) => s.loadState === 'error').length,
  };
};
