/**
 * PoolsModule - Worker pools management dashboard layout
 *
 * Displays panels related to pool operations:
 * - My Pools (primary) - Pool memberships summary
 * - Browse Pools (primary) - Pool discovery and search
 * - Pool Activity (secondary) - Recent pool activity
 */
import { useState } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { MyPools } from '@/components/pools/MyPools';
import { PoolList } from '@/components/pools/PoolList';
import { PoolDetail } from '@/components/pools/PoolDetail';
import { CreatePoolModal } from '@/components/pools/CreatePoolModal';
import { PanelErrorBoundary } from '@/components/ErrorBoundary';

export function PoolsModule() {
  const [selectedPoolId, setSelectedPoolId] = useState<string | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  // If a pool is selected, show pool detail view
  if (selectedPoolId) {
    return (
      <div
        id="pools-module"
        role="tabpanel"
        aria-labelledby="module-switcher-pools"
        className="h-full overflow-hidden"
        data-testid="pools-module"
      >
        <PanelErrorBoundary name="Pool Detail">
          <PoolDetail poolId={selectedPoolId} onBack={() => setSelectedPoolId(null)} />
        </PanelErrorBoundary>
      </div>
    );
  }

  return (
    <div
      id="pools-module"
      role="tabpanel"
      aria-labelledby="module-switcher-pools"
      className="grid grid-cols-3 gap-density-md h-full overflow-hidden"
      data-testid="pools-module"
    >
      {/* Column 1 - My Pools (primary) */}
      <div className="flex flex-col gap-density-md min-h-0">
        <PanelErrorBoundary name="My Pools">
          <Card prominence="primary" className="flex-1 flex flex-col min-h-0">
            <CardHeader>
              <CardTitle>My Pools</CardTitle>
            </CardHeader>
            <CardContent className="flex-1 overflow-auto scrollbar-thin">
              <MyPools onSelectPool={setSelectedPoolId} />
            </CardContent>
          </Card>
        </PanelErrorBoundary>
      </div>

      {/* Column 2 & 3 - Browse Pools (spans 2 columns) */}
      <div className="col-span-2 flex flex-col gap-density-md min-h-0">
        <PanelErrorBoundary name="Browse Pools">
          <Card prominence="primary" className="flex-1 flex flex-col min-h-0">
            <CardContent className="flex-1 overflow-auto scrollbar-thin p-density-md">
              <PoolList
                onSelectPool={setSelectedPoolId}
                onCreatePool={() => setIsCreateModalOpen(true)}
              />
            </CardContent>
          </Card>
        </PanelErrorBoundary>
      </div>

      {/* Create Pool Modal */}
      <CreatePoolModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSuccess={(poolId) => {
          setIsCreateModalOpen(false);
          setSelectedPoolId(poolId);
        }}
      />
    </div>
  );
}
