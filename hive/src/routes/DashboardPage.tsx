import { useEffect } from 'react';
import { DashboardLayout } from '@/components/dashboard/DashboardLayout';
import { setupNetworkHealthEventListeners, cleanupNetworkHealthEventListeners } from '@/stores';
import { createLogger } from '@/lib/logger';

const logger = createLogger('DashboardPage');

export function DashboardPage() {
  // Setup network health event listeners on mount
  useEffect(() => {
    setupNetworkHealthEventListeners().catch((err) =>
      logger.error('Failed to setup network health listeners:', err)
    );

    return () => {
      cleanupNetworkHealthEventListeners().catch((err) =>
        logger.error('Failed to cleanup network health listeners:', err)
      );
    };
  }, []);

  return <DashboardLayout />;
}
