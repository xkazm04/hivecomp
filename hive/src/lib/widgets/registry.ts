/**
 * Widget Registry
 *
 * Central registration and management for lazy-loaded widgets.
 * Provides dynamic widget discovery and loading coordination.
 */

import { lazy } from 'react';
import type {
  WidgetRegistration,
  WidgetMetadata,
  WidgetLoader,
  WidgetCategory,
  WidgetPriority,
  LazyWidgetComponent,
} from './types';
import { createLogger } from '@/lib/logger';

const logger = createLogger('WidgetRegistry');

/**
 * Widget registry singleton.
 * Manages all widget registrations and provides lookup functionality.
 */
class WidgetRegistry {
  private registrations = new Map<string, WidgetRegistration>();
  private categoryIndex = new Map<WidgetCategory, Set<string>>();
  private priorityIndex = new Map<WidgetPriority, Set<string>>();
  private loadedComponents = new Map<string, LazyWidgetComponent>();

  /**
   * Register a widget with the registry.
   */
  register(metadata: WidgetMetadata, loader: WidgetLoader): WidgetRegistration {
    if (this.registrations.has(metadata.id)) {
      logger.warn(`Widget "${metadata.id}" is already registered. Skipping.`);
      return this.registrations.get(metadata.id)!;
    }

    // Create lazy component with retry logic
    const Component = lazy(() => this.loadWithRetry(metadata.id, loader));

    const registration: WidgetRegistration = {
      metadata,
      loader,
      Component,
    };

    // Store registration
    this.registrations.set(metadata.id, registration);

    // Update category index
    if (!this.categoryIndex.has(metadata.category)) {
      this.categoryIndex.set(metadata.category, new Set());
    }
    this.categoryIndex.get(metadata.category)!.add(metadata.id);

    // Update priority index
    if (!this.priorityIndex.has(metadata.priority)) {
      this.priorityIndex.set(metadata.priority, new Set());
    }
    this.priorityIndex.get(metadata.priority)!.add(metadata.id);

    logger.debug(`Registered widget: ${metadata.id} (${metadata.category}/${metadata.priority})`);

    return registration;
  }

  /**
   * Load widget with retry logic.
   */
  private async loadWithRetry(
    id: string,
    loader: WidgetLoader,
    retries = 2
  ): Promise<{ default: React.ComponentType<any> }> {
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const module = await loader();
        logger.debug(`Widget "${id}" loaded successfully (attempt ${attempt + 1})`);
        return module;
      } catch (error) {
        if (attempt === retries) {
          logger.error(`Failed to load widget "${id}" after ${retries + 1} attempts:`, error);
          throw error;
        }
        logger.warn(`Retrying widget "${id}" load (attempt ${attempt + 2}/${retries + 1})`);
        // Exponential backoff
        await new Promise((resolve) => setTimeout(resolve, Math.pow(2, attempt) * 100));
      }
    }
    throw new Error(`Failed to load widget "${id}"`);
  }

  /**
   * Unregister a widget.
   */
  unregister(id: string): boolean {
    const registration = this.registrations.get(id);
    if (!registration) {
      return false;
    }

    // Remove from indices
    const category = registration.metadata.category;
    this.categoryIndex.get(category)?.delete(id);

    const priority = registration.metadata.priority;
    this.priorityIndex.get(priority)?.delete(id);

    // Remove from registrations
    this.registrations.delete(id);
    this.loadedComponents.delete(id);

    logger.debug(`Unregistered widget: ${id}`);
    return true;
  }

  /**
   * Get a widget registration by ID.
   */
  get(id: string): WidgetRegistration | undefined {
    return this.registrations.get(id);
  }

  /**
   * Get all registered widget IDs.
   */
  getAllIds(): string[] {
    return Array.from(this.registrations.keys());
  }

  /**
   * Get all registrations.
   */
  getAll(): WidgetRegistration[] {
    return Array.from(this.registrations.values());
  }

  /**
   * Get widgets by category.
   */
  getByCategory(category: WidgetCategory): WidgetRegistration[] {
    const ids = this.categoryIndex.get(category);
    if (!ids) return [];
    return Array.from(ids)
      .map((id) => this.registrations.get(id))
      .filter((r): r is WidgetRegistration => r !== undefined);
  }

  /**
   * Get widgets by priority.
   */
  getByPriority(priority: WidgetPriority): WidgetRegistration[] {
    const ids = this.priorityIndex.get(priority);
    if (!ids) return [];
    return Array.from(ids)
      .map((id) => this.registrations.get(id))
      .filter((r): r is WidgetRegistration => r !== undefined);
  }

  /**
   * Get widgets for beginner mode.
   */
  getBeginnerModeWidgets(): WidgetRegistration[] {
    return this.getAll().filter((r) => r.metadata.beginnerMode === true);
  }

  /**
   * Get widgets sorted by priority and estimated size.
   */
  getSortedByLoadOrder(): WidgetRegistration[] {
    const priorityOrder: Record<WidgetPriority, number> = {
      critical: 0,
      high: 1,
      medium: 2,
      low: 3,
    };

    return this.getAll().sort((a, b) => {
      // First sort by priority
      const priorityDiff = priorityOrder[a.metadata.priority] - priorityOrder[b.metadata.priority];
      if (priorityDiff !== 0) return priorityDiff;

      // Then by estimated size (smaller first)
      const sizeA = a.metadata.estimatedSizeKb ?? 0;
      const sizeB = b.metadata.estimatedSizeKb ?? 0;
      return sizeA - sizeB;
    });
  }

  /**
   * Preload a widget by ID.
   */
  async preload(id: string): Promise<void> {
    const registration = this.registrations.get(id);
    if (!registration) {
      logger.warn(`Cannot preload unknown widget: ${id}`);
      return;
    }

    try {
      await registration.loader();
      logger.debug(`Preloaded widget: ${id}`);
    } catch (error) {
      logger.error(`Failed to preload widget "${id}":`, error);
    }
  }

  /**
   * Preload widgets by priority.
   */
  async preloadByPriority(priority: WidgetPriority): Promise<void> {
    const widgets = this.getByPriority(priority);
    await Promise.all(widgets.map((w) => this.preload(w.metadata.id)));
  }

  /**
   * Preload all critical widgets.
   */
  async preloadCritical(): Promise<void> {
    await this.preloadByPriority('critical');
  }

  /**
   * Get registry statistics.
   */
  getStats(): {
    total: number;
    byCategory: Record<WidgetCategory, number>;
    byPriority: Record<WidgetPriority, number>;
    estimatedTotalSizeKb: number;
  } {
    const byCategory: Record<WidgetCategory, number> = {
      core: 0,
      earnings: 0,
      monitoring: 0,
      market: 0,
      network: 0,
      alerts: 0,
      analytics: 0,
    };

    const byPriority: Record<WidgetPriority, number> = {
      critical: 0,
      high: 0,
      medium: 0,
      low: 0,
    };

    let estimatedTotalSizeKb = 0;

    for (const registration of this.registrations.values()) {
      byCategory[registration.metadata.category]++;
      byPriority[registration.metadata.priority]++;
      estimatedTotalSizeKb += registration.metadata.estimatedSizeKb ?? 0;
    }

    return {
      total: this.registrations.size,
      byCategory,
      byPriority,
      estimatedTotalSizeKb,
    };
  }

  /**
   * Clear all registrations (for testing).
   */
  clear(): void {
    this.registrations.clear();
    this.categoryIndex.clear();
    this.priorityIndex.clear();
    this.loadedComponents.clear();
  }
}

// Export singleton instance
export const widgetRegistry = new WidgetRegistry();

// Export class for testing
export { WidgetRegistry };
