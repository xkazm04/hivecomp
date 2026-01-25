/**
 * Lazy Dashboard Layout
 *
 * Optimized dashboard layout using the modular widget system
 * with lazy loading and deferred initialization for reduced
 * initial bundle size.
 */

import { useCallback, useEffect, Suspense, lazy, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useSettingsStore,
  usePoolStore,
  useDisplayStore,
  setupJobQueueEventListeners,
  cleanupJobQueueEventListeners,
  setupOpportunityEventListeners,
  cleanupOpportunityEventListeners,
} from '@/stores';
import { useBufferOverflowAlert } from '@/hooks/useBufferOverflowAlert';
import { useAvailabilityMismatchAlert } from '@/hooks/useAvailabilityMismatchAlert';
import { useThermalThrottleWarning } from '@/hooks/useThermalThrottleWarning';
import { createLogger } from '@/lib/logger';
import { registerAllWidgets, useWidgetPreloader, LazyWidget } from '@/lib/widgets';

// Lazy load heavy components
const SettingsPage = lazy(() =>
  import('@/components/settings').then((m) => ({ default: m.SettingsPage }))
);
const TroubleshootingWizard = lazy(() =>
  import('./TroubleshootingWizard').then((m) => ({ default: m.TroubleshootingWizard }))
);
const PublicProfileCard = lazy(() =>
  import('@/components/reputation').then((m) => ({ default: m.PublicProfileCard }))
);

// Eagerly load critical widgets
const StatusHeader = lazy(() =>
  import('./StatusHeader').then((m) => ({ default: m.StatusHeader }))
);
const BottomBar = lazy(() => import('./BottomBar').then((m) => ({ default: m.BottomBar })));
const BeginnerModeToggle = lazy(() =>
  import('./BeginnerModeToggle').then((m) => ({ default: m.BeginnerModeToggle }))
);
const AmbientLightOverlay = lazy(() =>
  import('./AmbientLightOverlay').then((m) => ({ default: m.AmbientLightOverlay }))
);
const PanelConnectionLines = lazy(() =>
  import('./PanelConnectionLines').then((m) => ({ default: m.PanelConnectionLines }))
);
const JobTimeoutTracker = lazy(() =>
  import('./JobTimeoutTracker').then((m) => ({ default: m.JobTimeoutTracker }))
);

// Import widget grids
import { BeginnerWidgetGrid, AdvancedWidgetGrid } from './WidgetGrid';

const logger = createLogger('LazyDashboardLayout');

// Register all widgets on module load
let widgetsRegistered = false;
function ensureWidgetsRegistered() {
  if (!widgetsRegistered) {
    registerAllWidgets();
    widgetsRegistered = true;
    logger.debug('Widgets registered');
  }
}

/**
 * Loading fallback for lazy components.
 */
function ComponentLoadingFallback() {
  return <div className="animate-pulse bg-comqute-surface/30 rounded-lg h-12" />;
}

/**
 * Lazy Dashboard Layout component.
 *
 * Optimized version of DashboardLayout that uses the modular widget
 * system for lazy loading and deferred initialization.
 */
export function LazyDashboardLayout() {
  const navigate = useNavigate();
  const openSettings = useSettingsStore((s) => s.openSettings);
  const myPools = usePoolStore((s) => s.myPools);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const isBeginnerMode = useDisplayStore((s) => s.isBeginnerMode);
  const setBeginnerMode = useDisplayStore((s) => s.setBeginnerMode);

  // Ensure widgets are registered
  useEffect(() => {
    ensureWidgetsRegistered();
  }, []);

  // Use widget preloader for intelligent loading
  useWidgetPreloader({
    preloadCritical: true,
    immediatePreload: ['earnings', 'gpu-stats', 'network-health'],
    highPriorityDelay: 500,
    mediumPriorityDelay: 2000,
    lowPriorityDelay: 4000,
  });

  // Listen for buffer overflow critical alerts
  useBufferOverflowAlert();

  // Listen for worker availability mismatch warnings
  useAvailabilityMismatchAlert();

  // Monitor GPU temperature and detect thermal throttling
  useThermalThrottleWarning();

  // Setup job queue event listeners
  useEffect(() => {
    setupJobQueueEventListeners().catch((err) =>
      logger.error('Failed to setup job queue listeners:', err)
    );

    return () => {
      cleanupJobQueueEventListeners().catch((err) =>
        logger.error('Failed to cleanup job queue listeners:', err)
      );
    };
  }, []);

  // Setup opportunity alert event listeners
  useEffect(() => {
    setupOpportunityEventListeners().catch((err) =>
      logger.error('Failed to setup opportunity listeners:', err)
    );

    return () => {
      cleanupOpportunityEventListeners().catch((err) =>
        logger.error('Failed to cleanup opportunity listeners:', err)
      );
    };
  }, []);

  // Handle keyboard shortcut for settings (Ctrl+,)
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault();
        openSettings('models');
      }
    },
    [openSettings]
  );

  return (
    <div
      className="h-screen flex flex-col bg-comqute-dark"
      onKeyDown={handleKeyDown}
      data-testid="dashboard-layout"
    >
      {/* Skip to main content link for keyboard users */}
      <a href="#main-content" className="skip-link" data-testid="skip-to-main-link">
        Skip to main content
      </a>

      {/* Settings Page (modal overlay) - Lazy loaded */}
      <Suspense fallback={null}>
        <SettingsPage />
      </Suspense>

      {/* Troubleshooting Wizard (modal overlay) - Lazy loaded */}
      <Suspense fallback={null}>
        <TroubleshootingWizard />
      </Suspense>

      {/* Alert widgets - Lazy loaded with Suspense */}
      <Suspense fallback={null}>
        <LazyWidget id="opportunity-toast" />
      </Suspense>
      <Suspense fallback={null}>
        <LazyWidget id="buffer-overflow-alert" />
      </Suspense>
      <Suspense fallback={null}>
        <LazyWidget id="availability-mismatch-alert" />
      </Suspense>
      <Suspense fallback={null}>
        <LazyWidget id="thermal-throttle-warning" />
      </Suspense>

      {/* Public Profile Modal - Lazy loaded */}
      {showProfileModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
          onClick={() => setShowProfileModal(false)}
          data-testid="public-profile-modal-backdrop"
        >
          <div onClick={(e) => e.stopPropagation()}>
            <Suspense fallback={<ComponentLoadingFallback />}>
              <PublicProfileCard onClose={() => setShowProfileModal(false)} />
            </Suspense>
          </div>
        </div>
      )}

      {/* Header */}
      <header
        className="h-14 bg-comqute-darker border-b border-comqute-border flex items-center justify-between px-4"
        role="banner"
      >
        <div className="flex items-center gap-3">
          <h1 className="text-fluid-2xl font-bold text-gradient">Comqute</h1>
          <span className="text-comqute-muted text-fluid-sm font-mono">/ Worker</span>
        </div>
        <div className="flex items-center gap-2">
          {/* Beginner Mode Toggle - Lazy loaded */}
          <Suspense fallback={<ComponentLoadingFallback />}>
            <BeginnerModeToggle />
          </Suspense>

          {/* Pools Button */}
          <button
            onClick={() => navigate('/pools')}
            className="min-w-11 min-h-11 p-2.5 rounded-lg transition-all duration-200 ease-[cubic-bezier(0.4,0,0.2,1)] group hover:bg-comqute-card hover:scale-110 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 focus-visible:ring-offset-2 focus-visible:ring-offset-comqute-darker flex items-center justify-center relative"
            title="Worker Pools"
            aria-label="Open worker pools"
            data-testid="open-pools-btn"
          >
            <svg
              viewBox="0 0 24 24"
              className="w-5 h-5 text-comqute-muted group-hover:text-cyan-400 transition-colors duration-200"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <circle cx="12" cy="8" r="4" />
              <path d="M4 20c0-4 4-6 8-6s8 2 8 6" strokeLinecap="round" />
              <circle cx="18" cy="10" r="3" strokeWidth="1.5" />
              <circle cx="6" cy="10" r="3" strokeWidth="1.5" />
            </svg>
            {myPools.length > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 bg-cyan-500 text-white text-fluid-xs font-bold rounded-full flex items-center justify-center">
                {myPools.length}
              </span>
            )}
          </button>

          {/* Reputation & Achievements Button */}
          <button
            onClick={() => navigate('/reputation')}
            className="min-w-11 min-h-11 p-2.5 rounded-lg transition-all duration-200 ease-[cubic-bezier(0.4,0,0.2,1)] group hover:bg-comqute-card hover:scale-110 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 focus-visible:ring-offset-comqute-darker flex items-center justify-center"
            title="Reputation & Achievements"
            aria-label="Open reputation and achievements"
            data-testid="open-reputation-btn"
          >
            <svg
              viewBox="0 0 24 24"
              className="w-5 h-5 text-comqute-muted group-hover:text-amber-400 transition-colors duration-200"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
              <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
              <path d="M4 22h16" />
              <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
              <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
              <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
            </svg>
          </button>

          {/* View Profile Button */}
          <button
            onClick={() => setShowProfileModal(true)}
            className="min-w-11 min-h-11 p-2.5 rounded-lg transition-all duration-200 ease-[cubic-bezier(0.4,0,0.2,1)] group hover:bg-comqute-card hover:scale-110 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-comqute-cyan focus-visible:ring-offset-2 focus-visible:ring-offset-comqute-darker flex items-center justify-center"
            title="View Public Profile"
            aria-label="View public profile"
            data-testid="open-profile-btn"
          >
            <svg
              viewBox="0 0 24 24"
              className="w-5 h-5 text-comqute-muted group-hover:text-comqute-cyan transition-colors duration-200"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
              <circle cx="12" cy="7" r="4" />
            </svg>
          </button>

          {/* Settings Button */}
          <button
            onClick={() => openSettings('models')}
            className="min-w-11 min-h-11 p-2.5 rounded-lg transition-all duration-200 ease-[cubic-bezier(0.4,0,0.2,1)] group hover:bg-comqute-card hover:scale-110 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-comqute-fuchsia focus-visible:ring-offset-2 focus-visible:ring-offset-comqute-darker flex items-center justify-center"
            title="Settings (Ctrl+,)"
            aria-label="Open settings"
            data-testid="open-settings-btn"
          >
            <svg
              viewBox="0 0 24 24"
              className="w-5 h-5 text-comqute-muted group-hover:text-comqute-fuchsia transition-colors duration-200"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 01-2-2 2 2 0 012-2h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z" />
            </svg>
          </button>
        </div>
      </header>

      {/* Status header bar - Lazy loaded */}
      <Suspense fallback={<ComponentLoadingFallback />}>
        <StatusHeader />
      </Suspense>

      {/* Job timeout tracker - Lazy loaded */}
      <div className="px-4 pt-2">
        <Suspense fallback={null}>
          <JobTimeoutTracker />
        </Suspense>
      </div>

      {/* Ambient light reflection - Lazy loaded */}
      <Suspense fallback={null}>
        <AmbientLightOverlay />
      </Suspense>

      {/* Main content */}
      <main
        id="main-content"
        className="flex-1 p-4 overflow-auto relative grid-pattern-bg"
        role="main"
        tabIndex={-1}
      >
        {/* Panel Connection Lines SVG overlay - only in advanced mode */}
        {!isBeginnerMode && (
          <Suspense fallback={null}>
            <PanelConnectionLines />
          </Suspense>
        )}

        {isBeginnerMode ? (
          <div className="max-w-5xl mx-auto h-full flex flex-col gap-4">
            {/* Beginner Mode Widget Grid */}
            <div className="flex-1">
              <BeginnerWidgetGrid />
            </div>

            {/* Show me more expansion button */}
            <div className="flex justify-center pb-2">
              <button
                onClick={() => setBeginnerMode(false)}
                className="group flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-comqute-card to-comqute-darker border border-comqute-border hover:border-comqute-cyan/50 transition-all duration-300 ease-out hover:shadow-[0_0_20px_rgba(34,211,238,0.15)]"
                data-testid="show-more-widgets-btn"
                aria-label="Show more dashboard widgets"
              >
                <span className="text-comqute-muted group-hover:text-comqute-text transition-colors duration-200">
                  Ready for more?
                </span>
                <span className="text-comqute-cyan font-medium group-hover:text-white transition-colors duration-200">
                  Show me more
                </span>
                <svg
                  viewBox="0 0 24 24"
                  className="w-5 h-5 text-comqute-cyan group-hover:translate-y-0.5 transition-transform duration-200"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <path d="M19 9l-7 7-7-7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>
          </div>
        ) : (
          /* Advanced Mode Widget Grid */
          <AdvancedWidgetGrid />
        )}
      </main>

      {/* Bottom bar - Lazy loaded */}
      <Suspense fallback={<ComponentLoadingFallback />}>
        <BottomBar />
      </Suspense>
    </div>
  );
}

export default LazyDashboardLayout;
