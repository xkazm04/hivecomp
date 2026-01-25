import { useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { cn } from '@/lib/cn';
import { PoolList } from './PoolList';
import { MyPools } from './MyPools';
import { PoolDetail } from './PoolDetail';
import { CreatePoolModal } from './CreatePoolModal';
import { usePoolStore } from '@/stores';

type PoolView = 'browse' | 'my-pools' | 'detail';

export interface PoolsPageProps {
  className?: string;
  onBack?: () => void;
}

/**
 * Main pools page with navigation between browse, my pools, and pool detail views
 */
export function PoolsPage({ className, onBack }: PoolsPageProps) {
  const navigate = useNavigate();
  const [view, setView] = useState<PoolView>('browse');
  const [selectedPoolId, setSelectedPoolId] = useState<string | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const { myPools } = usePoolStore();

  const handleBackToMain = useCallback(() => {
    if (onBack) {
      onBack();
    } else {
      navigate('/');
    }
  }, [onBack, navigate]);

  const handleSelectPool = useCallback((poolId: string) => {
    setSelectedPoolId(poolId);
    setView('detail');
  }, []);

  const handleBack = useCallback(() => {
    setSelectedPoolId(null);
    setView('browse');
  }, []);

  const handleCreatePool = useCallback(() => {
    setIsCreateModalOpen(true);
  }, []);

  const handlePoolCreated = useCallback((poolId: string) => {
    setIsCreateModalOpen(false);
    setSelectedPoolId(poolId);
    setView('detail');
  }, []);

  // Render detail view
  if (view === 'detail' && selectedPoolId) {
    return (
      <div className={cn('p-6', className)} data-testid="pools-page">
        <PoolDetail poolId={selectedPoolId} onBack={handleBack} />
      </div>
    );
  }

  // Render browse/my-pools view
  return (
    <div className={cn('p-6', className)} data-testid="pools-page">
      {/* Header with Back Button */}
      <div className="flex items-center gap-4 mb-6">
        <button
          onClick={handleBackToMain}
          className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-gray-400 hover:text-white hover:bg-comqute-surface/50 transition-colors"
          data-testid="back-to-main-btn"
        >
          <BackIcon className="w-4 h-4" />
          Back to Dashboard
        </button>
        <div className="h-6 w-px bg-comqute-border" />
        <button
          onClick={() => setView('browse')}
          className={cn(
            'px-4 py-2 rounded-lg text-sm font-medium transition-colors',
            view === 'browse' ? 'bg-cyan-500/20 text-cyan-400' : 'text-gray-400 hover:text-white'
          )}
          data-testid="browse-pools-tab"
        >
          <BrowseIcon className="w-4 h-4 inline mr-2" />
          Browse Pools
        </button>
        <button
          onClick={() => setView('my-pools')}
          className={cn(
            'px-4 py-2 rounded-lg text-sm font-medium transition-colors',
            view === 'my-pools' ? 'bg-cyan-500/20 text-cyan-400' : 'text-gray-400 hover:text-white'
          )}
          data-testid="my-pools-tab"
        >
          <MyPoolsIcon className="w-4 h-4 inline mr-2" />
          My Pools
          {myPools.length > 0 && (
            <span className="ml-2 px-1.5 py-0.5 text-xs bg-hive-border rounded-full">
              {myPools.length}
            </span>
          )}
        </button>
      </div>

      {/* View Content */}
      {view === 'browse' ? (
        <PoolList onSelectPool={handleSelectPool} onCreatePool={handleCreatePool} />
      ) : (
        <MyPools onSelectPool={handleSelectPool} />
      )}

      {/* Create Pool Modal */}
      <CreatePoolModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSuccess={handlePoolCreated}
      />
    </div>
  );
}

// =============================================================================
// Icons
// =============================================================================

function BackIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      aria-hidden="true"
    >
      <path d="M10 12L6 8l4-4" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function BrowseIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      aria-hidden="true"
    >
      <circle cx="7" cy="7" r="5" strokeWidth="1.5" />
      <path d="M11 11l3 3" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function MyPoolsIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      aria-hidden="true"
    >
      <circle cx="6" cy="5" r="3" strokeWidth="1.5" />
      <path d="M2 14c0-2.5 2-4 4-4s4 1.5 4 4" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="11" cy="6" r="2" strokeWidth="1.5" />
      <path d="M14 13c0-1.5-1-2.5-2.5-2.5" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
