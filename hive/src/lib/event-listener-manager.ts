/**
 * Event Listener Manager
 *
 * A shared utility for managing Tauri event listeners with proper cleanup,
 * double-setup prevention, and type-safe handlers.
 */
import { listen, type UnlistenFn } from '@/lib/tauri';
import { createLogger } from '@/lib/logger';

const logger = createLogger('EventListenerManager');

/**
 * Configuration for a single event listener.
 * Each listener can have its own payload type.
 */
export interface EventListenerConfig<T = unknown> {
  /** The Tauri event name to listen for */
  eventName: string;
  /** Handler function called when the event is received */
  handler: (event: { payload: T }) => void;
}

/**
 * Internal type that allows heterogeneous event listener configs.
 * Uses 'any' internally to allow arrays with different payload types.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyEventListenerConfig = EventListenerConfig<any>;

/**
 * Manages a group of Tauri event listeners with automatic cleanup,
 * double-setup prevention, and logging.
 *
 * @example
 * ```ts
 * const manager = createEventListenerManager('JobStore');
 *
 * await manager.setup([
 *   { eventName: 'job_assigned', handler: (e) => store.setJob(e.payload) },
 *   { eventName: 'job_completed', handler: (e) => store.clearJob() },
 * ]);
 *
 * // Later, when cleaning up:
 * await manager.cleanup();
 * ```
 */
export interface EventListenerManager {
  /**
   * Set up all event listeners.
   * Automatically cleans up any existing listeners before setting up new ones.
   * Each listener in the array can have its own payload type.
   */
  setup: (configs: AnyEventListenerConfig[]) => Promise<void>;

  /**
   * Clean up all registered event listeners.
   */
  cleanup: () => Promise<void>;

  /**
   * Check if listeners are currently set up.
   */
  isSetup: () => boolean;

  /**
   * Add a single listener to the manager.
   * Useful for adding listeners dynamically after initial setup.
   */
  addListener: <T>(config: EventListenerConfig<T>) => Promise<void>;
}

/**
 * Creates an event listener manager for a specific store/component.
 *
 * @param name - A descriptive name for this manager (used in logging)
 * @returns An EventListenerManager instance
 */
export function createEventListenerManager(name: string): EventListenerManager {
  let unlistenFns: UnlistenFn[] = [];
  let isListenersSetup = false;

  const cleanup = async (): Promise<void> => {
    if (unlistenFns.length === 0) {
      return;
    }

    logger.log(`[${name}] Cleaning up ${unlistenFns.length} event listener(s)`);

    for (const unlisten of unlistenFns) {
      try {
        unlisten();
      } catch (error) {
        logger.warn(`[${name}] Error during listener cleanup:`, error);
      }
    }

    unlistenFns = [];
    isListenersSetup = false;
  };

  const setup = async (configs: AnyEventListenerConfig[]): Promise<void> => {
    // Always clean up existing listeners before setting up new ones
    await cleanup();

    if (configs.length === 0) {
      logger.warn(`[${name}] No listeners configured`);
      return;
    }

    logger.log(`[${name}] Setting up ${configs.length} event listener(s)`);

    for (const config of configs) {
      try {
        const unlisten = await listen(config.eventName, config.handler);
        unlistenFns.push(unlisten);
        logger.log(`[${name}] Listening for: ${config.eventName}`);
      } catch (error) {
        logger.error(`[${name}] Failed to set up listener for ${config.eventName}:`, error);
        // Continue setting up other listeners even if one fails
      }
    }

    isListenersSetup = unlistenFns.length > 0;
    logger.log(`[${name}] Event listeners setup complete`);
  };

  const addListener = async <T>(config: EventListenerConfig<T>): Promise<void> => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const unlisten = await listen(config.eventName, config.handler as any);
      unlistenFns.push(unlisten);
      logger.log(`[${name}] Added listener for: ${config.eventName}`);
    } catch (error) {
      logger.error(`[${name}] Failed to add listener for ${config.eventName}:`, error);
      throw error;
    }
  };

  const isSetup = (): boolean => isListenersSetup;

  return {
    setup,
    cleanup,
    isSetup,
    addListener,
  };
}

/**
 * A simplified helper for stores that need to manage event listeners
 * with setup/cleanup exported functions.
 *
 * @example
 * ```ts
 * // In your store file:
 * const { setupListeners, cleanupListeners } = createStoreEventListeners(
 *   'JobStore',
 *   () => {
 *     const store = useJobStore.getState();
 *     return [
 *       { eventName: 'job_assigned', handler: (e) => store.setCurrentJob(e.payload) },
 *       { eventName: 'job_completed', handler: () => store.clearCurrentJob() },
 *     ];
 *   }
 * );
 *
 * export const setupJobEventListeners = setupListeners;
 * export const cleanupJobEventListeners = cleanupListeners;
 * ```
 */
export function createStoreEventListeners(
  name: string,
  getConfigs: () => AnyEventListenerConfig[]
): {
  setupListeners: () => Promise<void>;
  cleanupListeners: () => Promise<void>;
  isSetup: () => boolean;
} {
  const manager = createEventListenerManager(name);

  return {
    setupListeners: async () => {
      const configs = getConfigs();
      await manager.setup(configs);
    },
    cleanupListeners: manager.cleanup,
    isSetup: manager.isSetup,
  };
}
