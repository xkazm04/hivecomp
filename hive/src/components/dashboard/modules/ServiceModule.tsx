/**
 * ServiceModule - Service category dashboard layout
 *
 * Displays panels related to GPU service operations:
 * - Connection Panel (connection prerequisite)
 * - Job Queue (primary)
 * - GPU Stats (primary)
 * - Performance Benchmark (secondary)
 * - Activity Feed (secondary)
 * - Uptime SLA (secondary)
 * - Reputation (tertiary)
 */
import { ConnectionPanel } from '../ConnectionPanel';
import { JobQueuePanel } from '../JobQueuePanel';
import { GpuStatsWidget } from '../GpuStatsWidget';
import { BenchmarkPanel } from '../BenchmarkPanel';
import { ActivityFeed } from '../ActivityFeed';
import { UptimeSLAPanel } from '../UptimeSLAPanel';
import { ReputationPanel } from '@/components/reputation';
import { PanelErrorBoundary } from '@/components/ErrorBoundary';
import { useUISettingsStore } from '@/stores/ui-settings-store';

export function ServiceModule() {
  const isBeginnerMode = useUISettingsStore((s) => s.isBeginnerMode);

  if (isBeginnerMode) {
    return (
      <div
        id="service-module"
        role="tabpanel"
        aria-labelledby="module-switcher-service"
        className="grid grid-cols-2 gap-density-md h-full overflow-hidden"
        data-testid="service-module"
      >
        {/* Column 1 - Connection & Job Queue */}
        <div className="flex flex-col gap-density-md min-h-0">
          <PanelErrorBoundary name="Connection">
            <ConnectionPanel />
          </PanelErrorBoundary>
          <PanelErrorBoundary name="Job Queue">
            <JobQueuePanel prominence="primary" />
          </PanelErrorBoundary>
        </div>

        {/* Column 2 - GPU Stats */}
        <div className="flex flex-col gap-density-md min-h-0">
          <PanelErrorBoundary name="GPU Stats">
            <GpuStatsWidget prominence="primary" />
          </PanelErrorBoundary>
        </div>
      </div>
    );
  }

  return (
    <div
      id="service-module"
      role="tabpanel"
      aria-labelledby="module-switcher-service"
      className="grid grid-cols-3 gap-density-md h-full overflow-hidden"
      data-testid="service-module"
    >
      {/* Column 1 - Connection & Job Queue */}
      <div className="flex flex-col gap-density-md min-h-0">
        <PanelErrorBoundary name="Connection">
          <ConnectionPanel />
        </PanelErrorBoundary>
        <PanelErrorBoundary name="Job Queue">
          <JobQueuePanel prominence="primary" />
        </PanelErrorBoundary>
      </div>

      {/* Column 2 - GPU & Performance */}
      <div className="flex flex-col gap-density-md min-h-0">
        <PanelErrorBoundary name="GPU Stats">
          <GpuStatsWidget prominence="primary" />
        </PanelErrorBoundary>
        <PanelErrorBoundary name="Benchmark">
          <BenchmarkPanel prominence="secondary" />
        </PanelErrorBoundary>
      </div>

      {/* Column 3 - Activity & Status */}
      <div className="flex flex-col gap-density-md min-h-0">
        <PanelErrorBoundary name="Activity Feed">
          <ActivityFeed prominence="secondary" />
        </PanelErrorBoundary>
        <PanelErrorBoundary name="Uptime SLA">
          <UptimeSLAPanel prominence="secondary" />
        </PanelErrorBoundary>
        <PanelErrorBoundary name="Reputation">
          <ReputationPanel prominence="tertiary" />
        </PanelErrorBoundary>
      </div>
    </div>
  );
}
