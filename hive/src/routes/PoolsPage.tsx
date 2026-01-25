import { PoolsPage as PoolsPageComponent } from '@/components/pools';

/**
 * Route page for worker pools
 */
export function PoolsPage() {
  return (
    <div className="min-h-screen bg-hive-darker">
      <PoolsPageComponent />
    </div>
  );
}
