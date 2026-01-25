/**
 * Widget System Types
 *
 * Type definitions for the modular widget system with lazy loading support.
 */

import type { ComponentType, ReactNode, LazyExoticComponent } from 'react';
import type { CardProminence } from '@/components/ui/Card';

/**
 * Widget categories for organization and filtering.
 */
export type WidgetCategory =
  | 'core' // Essential widgets always loaded
  | 'earnings' // Financial/earnings related
  | 'monitoring' // System/GPU monitoring
  | 'market' // Market/bidding related
  | 'network' // Network health/status
  | 'alerts' // Notifications/alerts
  | 'analytics'; // Charts/analytics

/**
 * Widget load priority for deferred initialization.
 */
export type WidgetPriority = 'critical' | 'high' | 'medium' | 'low';

/**
 * Standard props all widgets receive.
 */
export interface WidgetProps {
  /** Visual prominence level */
  prominence?: CardProminence;
  /** Additional class names */
  className?: string;
}

/**
 * Widget metadata for registration and loading decisions.
 */
export interface WidgetMetadata {
  /** Unique widget identifier */
  id: string;
  /** Display name for UI */
  displayName: string;
  /** Category for grouping */
  category: WidgetCategory;
  /** Load priority */
  priority: WidgetPriority;
  /** Short description */
  description?: string;
  /** Estimated bundle size in KB (for load ordering) */
  estimatedSizeKb?: number;
  /** Dependencies - other widget IDs that must load first */
  dependencies?: string[];
  /** Whether widget is visible in beginner mode */
  beginnerMode?: boolean;
  /** Minimum required screen width */
  minWidth?: number;
  /** Default column span in grid */
  defaultColSpan?: number;
  /** Default row span in grid */
  defaultRowSpan?: number;
}

/**
 * Widget component with display name.
 */
export type WidgetComponent = ComponentType<WidgetProps> & {
  displayName?: string;
};

/**
 * Lazy widget component for code splitting.
 */
export type LazyWidgetComponent = LazyExoticComponent<WidgetComponent>;

/**
 * Widget loader function type.
 */
export type WidgetLoader = () => Promise<{ default: WidgetComponent }>;

/**
 * Widget registration entry.
 */
export interface WidgetRegistration {
  /** Widget metadata */
  metadata: WidgetMetadata;
  /** Lazy loader function */
  loader: WidgetLoader;
  /** Fallback component for loading state */
  fallback?: ReactNode;
  /** Pre-resolved lazy component (created during registration) */
  Component?: LazyWidgetComponent;
}

/**
 * Widget instance for rendering.
 */
export interface WidgetInstance {
  /** Widget ID */
  id: string;
  /** Grid position (column) */
  col?: number;
  /** Grid position (row) */
  row?: number;
  /** Column span override */
  colSpan?: number;
  /** Row span override */
  rowSpan?: number;
  /** Prominence override */
  prominence?: CardProminence;
  /** Whether currently visible */
  visible: boolean;
}

/**
 * Widget load state.
 */
export type WidgetLoadState = 'pending' | 'loading' | 'loaded' | 'error';

/**
 * Widget runtime state.
 */
export interface WidgetState {
  /** Widget ID */
  id: string;
  /** Current load state */
  loadState: WidgetLoadState;
  /** Error message if failed */
  error?: string;
  /** Load start timestamp */
  loadStartedAt?: number;
  /** Load completion timestamp */
  loadedAt?: number;
}

/**
 * Layout configuration for widget arrangement.
 */
export interface WidgetLayout {
  /** Layout name/id */
  id: string;
  /** Display name */
  name: string;
  /** Number of columns */
  columns: number;
  /** Widget instances in this layout */
  widgets: WidgetInstance[];
  /** Whether this is for beginner mode */
  isBeginnerMode?: boolean;
}

/**
 * Widget store state.
 */
export interface WidgetStoreState {
  /** Registered widgets */
  registrations: Map<string, WidgetRegistration>;
  /** Widget runtime states */
  states: Map<string, WidgetState>;
  /** Current layout */
  currentLayout: WidgetLayout | null;
  /** Available layouts */
  layouts: WidgetLayout[];
}

/**
 * Widget store actions.
 */
export interface WidgetStoreActions {
  /** Register a widget */
  register: (registration: WidgetRegistration) => void;
  /** Unregister a widget */
  unregister: (id: string) => void;
  /** Get widget registration */
  getWidget: (id: string) => WidgetRegistration | undefined;
  /** Get all widgets by category */
  getByCategory: (category: WidgetCategory) => WidgetRegistration[];
  /** Get all widgets by priority */
  getByPriority: (priority: WidgetPriority) => WidgetRegistration[];
  /** Mark widget as loading */
  setLoading: (id: string) => void;
  /** Mark widget as loaded */
  setLoaded: (id: string) => void;
  /** Mark widget as error */
  setError: (id: string, error: string) => void;
  /** Preload widget by ID */
  preload: (id: string) => Promise<void>;
  /** Preload widgets by priority */
  preloadByPriority: (priority: WidgetPriority) => Promise<void>;
  /** Set current layout */
  setLayout: (layoutId: string) => void;
  /** Update widget visibility */
  setWidgetVisible: (id: string, visible: boolean) => void;
}

/**
 * Full widget store type.
 */
export type WidgetStore = WidgetStoreState & WidgetStoreActions;
