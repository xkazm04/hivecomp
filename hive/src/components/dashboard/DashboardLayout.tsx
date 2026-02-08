import { useCallback, useEffect } from 'react';
import { StatusHeader } from './StatusHeader';
import { BottomBar } from './BottomBar';
import { TroubleshootingWizard } from './TroubleshootingWizard';
import { OpportunityToast } from './OpportunityToast';
import { AmbientLightOverlay } from './AmbientLightOverlay';
import { BufferOverflowAlert } from './BufferOverflowAlert';
import { AvailabilityMismatchAlert } from './AvailabilityMismatchAlert';
import { ThermalThrottleWarning } from './ThermalThrottleWarning';
import { JobTimeoutTracker } from './JobTimeoutTracker';
import { ModuleSwitcher } from './ModuleSwitcher';
import { BeginnerModeToggle } from './BeginnerModeToggle';
import {
  ServiceModule,
  MarketModule,
  PoolsModule,
  ReputationModule,
  SettingsModule,
} from './modules';
import {
  setupJobQueueEventListeners,
  cleanupJobQueueEventListeners,
  setupOpportunityEventListeners,
  cleanupOpportunityEventListeners,
} from '@/stores';
import { useUISettingsStore } from '@/stores/ui-settings-store';
import { useBufferOverflowAlert } from '@/hooks/useBufferOverflowAlert';
import { useAvailabilityMismatchAlert } from '@/hooks/useAvailabilityMismatchAlert';
import { useThermalThrottleWarning } from '@/hooks/useThermalThrottleWarning';
import { createLogger } from '@/lib/logger';

const logger = createLogger('DashboardLayout');

export function DashboardLayout() {
  const activeModule = useUISettingsStore((s) => s.activeModule);
  const setActiveModule = useUISettingsStore((s) => s.setActiveModule);
  const isBeginnerMode = useUISettingsStore((s) => s.isBeginnerMode);

  // When switching to beginner mode, redirect away from hidden modules
  useEffect(() => {
    if (isBeginnerMode && !['service', 'settings'].includes(activeModule)) {
      setActiveModule('service');
    }
  }, [isBeginnerMode, activeModule, setActiveModule]);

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
      // Open settings with Ctrl+, (common settings shortcut)
      if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault();
        setActiveModule('settings');
      }
    },
    [setActiveModule]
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

      {/* Troubleshooting Wizard (modal overlay) */}
      <TroubleshootingWizard />

      {/* Opportunity Toast Notifications */}
      <OpportunityToast />

      {/* Buffer Overflow Critical Alert */}
      <BufferOverflowAlert />

      {/* Worker Availability Mismatch Warning */}
      <AvailabilityMismatchAlert />

      {/* Thermal Throttle Warning */}
      <ThermalThrottleWarning />

      {/* Header */}
      <header
        className="h-14 bg-comqute-darker border-b border-comqute-border flex items-center px-4"
        role="banner"
      >
        {/* Left section - Logo */}
        <div className="flex items-center gap-density-sm flex-shrink-0">
          <h1 className="text-fluid-2xl font-bold text-gradient">Comqute</h1>
          <span className="text-comqute-muted text-fluid-sm font-mono">/ Worker</span>
        </div>

        {/* Center section - Module Switcher */}
        <div className="flex-1 flex justify-center">
          <ModuleSwitcher />
        </div>

        {/* Right section - Mode toggle */}
        <div className="flex-shrink-0 w-[200px] flex justify-end">
          <BeginnerModeToggle />
        </div>
      </header>

      {/* Status header bar */}
      <StatusHeader />

      {/* Job timeout tracker - shown when a job is in progress */}
      <div className="px-4 pt-2">
        <JobTimeoutTracker />
      </div>

      {/* Ambient light reflection based on worker status */}
      <AmbientLightOverlay />

      {/* Main content */}
      <main
        id="main-content"
        className="flex-1 p-4 overflow-auto relative grid-pattern-bg"
        role="main"
        tabIndex={-1}
      >
        {/* Module-based content rendering */}
        {activeModule === 'service' && <ServiceModule />}
        {!isBeginnerMode && activeModule === 'market' && <MarketModule />}
        {!isBeginnerMode && activeModule === 'pools' && <PoolsModule />}
        {!isBeginnerMode && activeModule === 'reputation' && <ReputationModule />}
        {activeModule === 'settings' && <SettingsModule />}
      </main>

      {/* Bottom bar */}
      <BottomBar />
    </div>
  );
}
