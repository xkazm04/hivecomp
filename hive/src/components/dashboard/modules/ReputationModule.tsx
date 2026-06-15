/**
 * ReputationModule - Worker reputation and achievements dashboard layout
 *
 * Displays panels related to reputation:
 * - Tier Progress (primary) - Current tier and progress
 * - Achievements (primary) - Achievement showcase grid
 * - Feedback (secondary) - Recent feedback from clients
 * - Public Profile (secondary) - Preview and share profile
 */
import { useState, useEffect } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { ReputationPanel } from '@/components/reputation/ReputationPanel';
import { TierProgressCard } from '@/components/reputation/TierProgressCard';
import { AchievementShowcase } from '@/components/reputation/AchievementShowcase';
import { PublicProfileCard } from '@/components/reputation/PublicProfileCard';
import { PanelErrorBoundary } from '@/components/ErrorBoundary';
import { useReputationStore, useReputationStats } from '@/stores';

export function ReputationModule() {
  const [showProfilePreview, setShowProfilePreview] = useState(false);
  const stats = useReputationStats();
  const { fetchReputation, isLoading } = useReputationStore();

  useEffect(() => {
    fetchReputation();
  }, [fetchReputation]);

  return (
    <div
      id="reputation-module"
      role="tabpanel"
      aria-labelledby="module-switcher-reputation"
      className="grid grid-cols-3 gap-density-md h-full overflow-hidden"
      data-testid="reputation-module"
    >
      {/* Column 1 - Tier Progress & Quick Stats */}
      <div className="flex flex-col gap-density-md min-h-0">
        <PanelErrorBoundary name="Tier Progress">
          {isLoading || !stats ? (
            <Card prominence="primary" className="flex items-center justify-center p-8">
              <Spinner size="lg" />
            </Card>
          ) : (
            <TierProgressCard stats={stats} />
          )}
        </PanelErrorBoundary>

        <PanelErrorBoundary name="Profile Preview">
          <Card prominence="secondary" className="flex flex-col">
            <CardHeader>
              <CardTitle className="flex items-center justify-between text-fluid-base">
                <span>Public Profile</span>
                <button
                  onClick={() => setShowProfilePreview(true)}
                  disabled={isLoading || !stats}
                  className="text-[10px] text-cyan-400 hover:text-cyan-300 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  data-testid="preview-profile-btn"
                >
                  Preview
                </button>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {isLoading && !stats ? (
                <div
                  className="flex items-center justify-center py-2"
                  data-testid="profile-loading"
                >
                  <Spinner size="sm" />
                </div>
              ) : (
                <p className="text-[11px] text-gray-500">
                  Your public profile is visible to clients and pool members.
                </p>
              )}
            </CardContent>
          </Card>
        </PanelErrorBoundary>
      </div>

      {/* Column 2 - Main Reputation Panel */}
      <div className="flex flex-col gap-density-md min-h-0">
        <PanelErrorBoundary name="Reputation">
          <ReputationPanel prominence="primary" />
        </PanelErrorBoundary>
      </div>

      {/* Column 3 - Achievement Showcase */}
      <div className="flex flex-col gap-density-md min-h-0">
        <PanelErrorBoundary name="Achievements">
          <Card prominence="primary" className="flex-1 flex flex-col min-h-0">
            <CardHeader>
              <CardTitle>Achievements</CardTitle>
            </CardHeader>
            <CardContent className="flex-1 overflow-auto scrollbar-thin">
              <AchievementShowcase />
            </CardContent>
          </Card>
        </PanelErrorBoundary>
      </div>

      {/* Public Profile Preview Modal */}
      {showProfilePreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
          onClick={() => setShowProfilePreview(false)}
          data-testid="profile-preview-modal"
        >
          <div onClick={(e) => e.stopPropagation()}>
            <PublicProfileCard onClose={() => setShowProfilePreview(false)} />
          </div>
        </div>
      )}
    </div>
  );
}
