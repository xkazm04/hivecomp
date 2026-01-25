/**
 * Smart Alert Grouping Store
 *
 * Implements Datadog-style intelligent alert grouping and correlation.
 * Manages unified alerts, groups, correlation graphs, and related issues.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { debouncedStorage } from '@/lib/debounced-storage';
import {
  normalizeOpportunityAlert,
  normalizeBufferOverflowAlert,
  normalizeAvailabilityMismatchAlert,
  createAlertGroups,
  generateCorrelationGraph,
  findRelatedIssues,
  calculateGroupingStats,
  filterAlerts,
} from '@/lib/alert-correlation-engine';
import type {
  UnifiedAlert,
  AlertGroup,
  CorrelationGraph,
  RelatedIssuesData,
  SmartGroupingConfig,
  GroupingStats,
  AlertFilterOptions,
} from '@/types/alert-correlation';
import { DEFAULT_SMART_GROUPING_CONFIG } from '@/types/alert-correlation';
import type { OpportunityAlert } from '@/types/opportunity';
import type { BufferOverflowPayload, WorkerAvailabilityMismatchPayload } from '@/types/events';
import { createLogger } from '@/lib/logger';

const logger = createLogger('SmartAlertStore');

// ============================================================================
// Store Interface
// ============================================================================

interface SmartAlertState {
  // Unified alerts
  unifiedAlerts: UnifiedAlert[];

  // Grouped alerts
  alertGroups: AlertGroup[];

  // Selected group for detail view
  selectedGroupId: string | null;

  // Selected alert for related issues view
  selectedAlertId: string | null;

  // Correlation graph for selected group
  correlationGraph: CorrelationGraph | null;

  // Related issues for selected alert
  relatedIssues: RelatedIssuesData | null;

  // Grouping statistics
  groupingStats: GroupingStats | null;

  // Configuration
  config: SmartGroupingConfig;

  // Filter state
  filterOptions: AlertFilterOptions;

  // UI state
  isProcessing: boolean;
  lastProcessedAt: number | null;

  // Alert ingestion actions
  addOpportunityAlert: (alert: OpportunityAlert) => void;
  addOpportunityAlerts: (alerts: OpportunityAlert[]) => void;
  addBufferOverflowAlert: (payload: BufferOverflowPayload) => void;
  addAvailabilityMismatchAlert: (payload: WorkerAvailabilityMismatchPayload) => void;

  // Group management actions
  selectGroup: (groupId: string | null) => void;
  toggleGroupExpanded: (groupId: string) => void;
  dismissGroup: (groupId: string) => void;
  dismissAllGroups: () => void;

  // Alert management actions
  selectAlert: (alertId: string | null) => void;
  dismissAlert: (alertId: string) => void;

  // Processing actions
  reprocessAlerts: () => void;
  clearAllAlerts: () => void;

  // Configuration actions
  updateConfig: (config: Partial<SmartGroupingConfig>) => void;

  // Filter actions
  updateFilter: (options: Partial<AlertFilterOptions>) => void;
  clearFilter: () => void;

  // Computed getters
  getActiveGroups: () => AlertGroup[];
  getActiveAlerts: () => UnifiedAlert[];
  getCriticalGroups: () => AlertGroup[];
  getGroupById: (groupId: string) => AlertGroup | undefined;
  getAlertById: (alertId: string) => UnifiedAlert | undefined;
}

// ============================================================================
// Store Implementation
// ============================================================================

export const useSmartAlertStore = create<SmartAlertState>()(
  persist(
    (set, get) => ({
      // Initial state
      unifiedAlerts: [],
      alertGroups: [],
      selectedGroupId: null,
      selectedAlertId: null,
      correlationGraph: null,
      relatedIssues: null,
      groupingStats: null,
      config: DEFAULT_SMART_GROUPING_CONFIG,
      filterOptions: { showDismissed: false },
      isProcessing: false,
      lastProcessedAt: null,

      // Add single opportunity alert
      addOpportunityAlert: (alert) => {
        const unified = normalizeOpportunityAlert(alert);
        const state = get();

        // Check for duplicate
        if (state.unifiedAlerts.some((a) => a.id === unified.id)) {
          return;
        }

        const newAlerts = [unified, ...state.unifiedAlerts].slice(0, 100);
        const groups = createAlertGroups(
          filterAlerts(newAlerts, state.filterOptions),
          state.config
        );
        const stats = calculateGroupingStats(newAlerts, groups);

        set({
          unifiedAlerts: newAlerts,
          alertGroups: groups,
          groupingStats: stats,
          lastProcessedAt: Date.now(),
        });

        logger.debug('Added opportunity alert:', { alertId: unified.id });
      },

      // Add multiple opportunity alerts
      addOpportunityAlerts: (alerts) => {
        const state = get();
        const existingIds = new Set(state.unifiedAlerts.map((a) => a.id));

        const newUnified = alerts
          .map(normalizeOpportunityAlert)
          .filter((a) => !existingIds.has(a.id));

        if (newUnified.length === 0) return;

        const allAlerts = [...newUnified, ...state.unifiedAlerts].slice(0, 100);
        const groups = createAlertGroups(
          filterAlerts(allAlerts, state.filterOptions),
          state.config
        );
        const stats = calculateGroupingStats(allAlerts, groups);

        set({
          unifiedAlerts: allAlerts,
          alertGroups: groups,
          groupingStats: stats,
          lastProcessedAt: Date.now(),
        });

        logger.debug('Added opportunity alerts:', { count: newUnified.length });
      },

      // Add buffer overflow alert
      addBufferOverflowAlert: (payload) => {
        const id = `overflow-${payload.timestamp}-${payload.dropped_job_id}`;
        const unified = normalizeBufferOverflowAlert(payload, id);
        const state = get();

        // Check for duplicate
        if (state.unifiedAlerts.some((a) => a.id === unified.id)) {
          return;
        }

        const newAlerts = [unified, ...state.unifiedAlerts].slice(0, 100);
        const groups = createAlertGroups(
          filterAlerts(newAlerts, state.filterOptions),
          state.config
        );
        const stats = calculateGroupingStats(newAlerts, groups);

        set({
          unifiedAlerts: newAlerts,
          alertGroups: groups,
          groupingStats: stats,
          lastProcessedAt: Date.now(),
        });

        logger.debug('Added buffer overflow alert:', { alertId: unified.id });
      },

      // Add availability mismatch alert
      addAvailabilityMismatchAlert: (payload) => {
        const id = `mismatch-${payload.timestamp}-${payload.occurrence_count}`;
        const unified = normalizeAvailabilityMismatchAlert(payload, id);
        const state = get();

        // Check for duplicate
        if (state.unifiedAlerts.some((a) => a.id === unified.id)) {
          return;
        }

        const newAlerts = [unified, ...state.unifiedAlerts].slice(0, 100);
        const groups = createAlertGroups(
          filterAlerts(newAlerts, state.filterOptions),
          state.config
        );
        const stats = calculateGroupingStats(newAlerts, groups);

        set({
          unifiedAlerts: newAlerts,
          alertGroups: groups,
          groupingStats: stats,
          lastProcessedAt: Date.now(),
        });

        logger.debug('Added availability mismatch alert:', { alertId: unified.id });
      },

      // Select a group for detail view
      selectGroup: (groupId) => {
        const state = get();
        const group = groupId ? state.alertGroups.find((g) => g.id === groupId) : null;

        let graph: CorrelationGraph | null = null;
        if (group && state.config.showCorrelationGraph) {
          graph = generateCorrelationGraph(group, state.config);
        }

        set({
          selectedGroupId: groupId,
          correlationGraph: graph,
          selectedAlertId: null,
          relatedIssues: null,
        });
      },

      // Toggle group expansion
      toggleGroupExpanded: (groupId) => {
        set((state) => ({
          alertGroups: state.alertGroups.map((group) =>
            group.id === groupId ? { ...group, isExpanded: !group.isExpanded } : group
          ),
        }));
      },

      // Dismiss a group
      dismissGroup: (groupId) => {
        set((state) => ({
          alertGroups: state.alertGroups.map((group) =>
            group.id === groupId
              ? {
                  ...group,
                  isDismissed: true,
                  alerts: group.alerts.map((a) => ({ ...a, isDismissed: true })),
                }
              : group
          ),
          unifiedAlerts: state.unifiedAlerts.map((alert) => {
            const group = state.alertGroups.find((g) => g.id === groupId);
            if (group && group.alerts.some((a) => a.id === alert.id)) {
              return { ...alert, isDismissed: true };
            }
            return alert;
          }),
        }));

        logger.debug('Dismissed group:', { groupId });
      },

      // Dismiss all groups
      dismissAllGroups: () => {
        set((state) => ({
          alertGroups: state.alertGroups.map((group) => ({
            ...group,
            isDismissed: true,
            alerts: group.alerts.map((a) => ({ ...a, isDismissed: true })),
          })),
          unifiedAlerts: state.unifiedAlerts.map((alert) => ({
            ...alert,
            isDismissed: true,
          })),
          selectedGroupId: null,
          selectedAlertId: null,
          correlationGraph: null,
          relatedIssues: null,
        }));

        logger.debug('Dismissed all groups');
      },

      // Select an alert for related issues view
      selectAlert: (alertId) => {
        const state = get();
        const alert = alertId ? state.unifiedAlerts.find((a) => a.id === alertId) : null;

        let related: RelatedIssuesData | null = null;
        if (alert && state.config.showRelatedIssues) {
          related = findRelatedIssues(alert, state.unifiedAlerts, state.config);
        }

        set({
          selectedAlertId: alertId,
          relatedIssues: related,
        });
      },

      // Dismiss a single alert
      dismissAlert: (alertId) => {
        const state = get();

        const updatedAlerts = state.unifiedAlerts.map((alert) =>
          alert.id === alertId ? { ...alert, isDismissed: true } : alert
        );

        // Reprocess groups after dismissing
        const groups = createAlertGroups(
          filterAlerts(updatedAlerts, state.filterOptions),
          state.config
        );
        const stats = calculateGroupingStats(updatedAlerts, groups);

        set({
          unifiedAlerts: updatedAlerts,
          alertGroups: groups,
          groupingStats: stats,
        });

        logger.debug('Dismissed alert:', { alertId });
      },

      // Reprocess all alerts (useful after config change)
      reprocessAlerts: () => {
        const state = get();

        set({ isProcessing: true });

        const groups = createAlertGroups(
          filterAlerts(state.unifiedAlerts, state.filterOptions),
          state.config
        );
        const stats = calculateGroupingStats(state.unifiedAlerts, groups);

        set({
          alertGroups: groups,
          groupingStats: stats,
          isProcessing: false,
          lastProcessedAt: Date.now(),
        });

        logger.debug('Reprocessed alerts:', { groupCount: groups.length });
      },

      // Clear all alerts
      clearAllAlerts: () => {
        set({
          unifiedAlerts: [],
          alertGroups: [],
          selectedGroupId: null,
          selectedAlertId: null,
          correlationGraph: null,
          relatedIssues: null,
          groupingStats: null,
        });

        logger.debug('Cleared all alerts');
      },

      // Update configuration
      updateConfig: (configUpdate) => {
        const state = get();
        const newConfig = { ...state.config, ...configUpdate };

        set({ config: newConfig });

        // Reprocess with new config
        const groups = createAlertGroups(
          filterAlerts(state.unifiedAlerts, state.filterOptions),
          newConfig
        );
        const stats = calculateGroupingStats(state.unifiedAlerts, groups);

        set({
          alertGroups: groups,
          groupingStats: stats,
        });

        logger.debug('Updated config:', configUpdate);
      },

      // Update filter options
      updateFilter: (options) => {
        const state = get();
        const newOptions = { ...state.filterOptions, ...options };

        set({ filterOptions: newOptions });

        // Reprocess with new filter
        const groups = createAlertGroups(
          filterAlerts(state.unifiedAlerts, newOptions),
          state.config
        );
        const stats = calculateGroupingStats(state.unifiedAlerts, groups);

        set({
          alertGroups: groups,
          groupingStats: stats,
        });
      },

      // Clear filter
      clearFilter: () => {
        const state = get();
        const newOptions: AlertFilterOptions = { showDismissed: false };

        const groups = createAlertGroups(
          filterAlerts(state.unifiedAlerts, newOptions),
          state.config
        );
        const stats = calculateGroupingStats(state.unifiedAlerts, groups);

        set({
          filterOptions: newOptions,
          alertGroups: groups,
          groupingStats: stats,
        });
      },

      // Get active (non-dismissed) groups
      getActiveGroups: () => {
        return get().alertGroups.filter((g) => !g.isDismissed);
      },

      // Get active alerts
      getActiveAlerts: () => {
        return get().unifiedAlerts.filter((a) => !a.isDismissed);
      },

      // Get critical groups
      getCriticalGroups: () => {
        return get().alertGroups.filter((g) => !g.isDismissed && g.severity === 'critical');
      },

      // Get group by ID
      getGroupById: (groupId) => {
        return get().alertGroups.find((g) => g.id === groupId);
      },

      // Get alert by ID
      getAlertById: (alertId) => {
        return get().unifiedAlerts.find((a) => a.id === alertId);
      },
    }),
    {
      name: 'gpu-hive-smart-alerts',
      storage: debouncedStorage,
      partialize: (state) => ({
        config: state.config,
        filterOptions: state.filterOptions,
      }),
    }
  )
);

// ============================================================================
// Selector Hooks
// ============================================================================

/**
 * Get active alert groups
 */
export const useActiveGroups = () =>
  useSmartAlertStore((state) => state.alertGroups.filter((g) => !g.isDismissed));

/**
 * Get grouping statistics
 */
export const useGroupingStats = () => useSmartAlertStore((state) => state.groupingStats);

/**
 * Get smart grouping configuration
 */
export const useSmartGroupingConfig = () =>
  useSmartAlertStore((state) => ({
    config: state.config,
    updateConfig: state.updateConfig,
  }));

/**
 * Get selected group and correlation graph
 */
export const useSelectedGroup = () =>
  useSmartAlertStore((state) => ({
    group: state.selectedGroupId
      ? state.alertGroups.find((g) => g.id === state.selectedGroupId)
      : null,
    graph: state.correlationGraph,
    selectGroup: state.selectGroup,
  }));

/**
 * Get selected alert and related issues
 */
export const useSelectedAlert = () =>
  useSmartAlertStore((state) => ({
    alert: state.selectedAlertId
      ? state.unifiedAlerts.find((a) => a.id === state.selectedAlertId)
      : null,
    relatedIssues: state.relatedIssues,
    selectAlert: state.selectAlert,
  }));

/**
 * Get critical groups count
 */
export const useCriticalGroupsCount = () =>
  useSmartAlertStore(
    (state) => state.alertGroups.filter((g) => !g.isDismissed && g.severity === 'critical').length
  );
