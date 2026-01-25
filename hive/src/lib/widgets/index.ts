/**
 * Widget System
 *
 * Modular widget architecture with lazy loading and deferred initialization.
 * Provides dynamic widget registration, on-demand loading, and layout management.
 *
 * @example
 * ```tsx
 * // Register widgets on app startup
 * import { registerAllWidgets } from '@/lib/widgets';
 * registerAllWidgets();
 *
 * // Use lazy widget in component
 * import { LazyWidget } from '@/lib/widgets';
 * <LazyWidget id="earnings" prominence="primary" />
 * ```
 */

// Types
export type {
  WidgetCategory,
  WidgetPriority,
  WidgetProps,
  WidgetMetadata,
  WidgetComponent,
  LazyWidgetComponent,
  WidgetLoader,
  WidgetRegistration,
  WidgetInstance,
  WidgetLoadState,
  WidgetState,
  WidgetLayout,
  WidgetStore,
} from './types';

// Registry
export { widgetRegistry, WidgetRegistry } from './registry';

// Store
export {
  useWidgetStore,
  useWidgetState,
  useCurrentLayout,
  useVisibleWidgets,
  useWidgetLoadStates,
} from './store';

// Components
export {
  LazyWidget,
  DefaultLoadingFallback,
  ErrorFallback,
  type LazyWidgetProps,
} from './LazyWidget';

// Definitions
export {
  registerAllWidgets,
  getWidgetIdsByCategory,
  getBeginnerModeWidgetIds,
  getEstimatedBundleSize,
  WIDGET_IDS,
  type WidgetId,
} from './definitions';

// Hooks
export { useWidgetPreloader } from './hooks/useWidgetPreloader';
export { useWidgetVisibility } from './hooks/useWidgetVisibility';
