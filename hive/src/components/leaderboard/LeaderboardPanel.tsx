/**
 * LeaderboardPanel - Main leaderboard panel combining all leaderboard features
 *
 * Tabbed interface with:
 * - Individual rankings
 * - Team rankings
 * - Personal history
 * - Milestone badges
 * - Settings
 */
import { useState } from 'react';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { LeaderboardTable } from './LeaderboardTable';
import { TeamLeaderboard } from './TeamLeaderboard';
import { ContributionHistoryChart } from './ContributionHistoryChart';
import { MilestoneBadgesDisplay } from './MilestoneBadgesDisplay';
import { LeaderboardSettings } from './LeaderboardSettings';
import { useLeaderboardSettings, useCurrentUserRank } from '@/stores';

type LeaderboardTab = 'rankings' | 'teams' | 'history' | 'badges';

interface LeaderboardPanelProps {
  className?: string;
  defaultTab?: LeaderboardTab;
}

export function LeaderboardPanel({ className, defaultTab = 'rankings' }: LeaderboardPanelProps) {
  const [activeTab, setActiveTab] = useState<LeaderboardTab>(defaultTab);
  const [showSettings, setShowSettings] = useState(false);
  const settings = useLeaderboardSettings();
  const currentUserRank = useCurrentUserRank();

  const tabs: { id: LeaderboardTab; label: string; icon: React.ReactNode }[] = [
    { id: 'rankings', label: 'Rankings', icon: <RankingsIcon className="w-4 h-4" /> },
    { id: 'teams', label: 'Teams', icon: <TeamsIcon className="w-4 h-4" /> },
    { id: 'history', label: 'My History', icon: <HistoryIcon className="w-4 h-4" /> },
    { id: 'badges', label: 'Badges', icon: <BadgesIcon className="w-4 h-4" /> },
  ];

  return (
    <div className={cn('flex flex-col', className)} data-testid="leaderboard-panel">
      {/* Header */}
      <Card className="mb-4">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between flex-wrap gap-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-comqute-cyan to-comqute-fuchsia flex items-center justify-center">
                <TrophyIcon className="w-7 h-7 text-white" />
              </div>
              <div>
                <CardTitle className="text-xl">Contribution Leaderboard</CardTitle>
                <p className="text-sm text-gray-500">Compete with contributors worldwide</p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {/* Current Rank Badge */}
              {currentUserRank && (
                <div className="px-4 py-2 rounded-lg bg-comqute-cyan/10 border border-comqute-cyan/30">
                  <div className="text-xs text-gray-400">Your Rank</div>
                  <div className="text-xl font-bold text-comqute-cyan">#{currentUserRank}</div>
                </div>
              )}

              {/* Privacy Indicator */}
              <div
                className={cn(
                  'px-3 py-2 rounded-lg border flex items-center gap-2',
                  settings.privacyMode === 'anonymous'
                    ? 'bg-comqute-fuchsia/10 border-comqute-fuchsia/30'
                    : 'bg-comqute-surface/50 border-comqute-border'
                )}
              >
                {settings.privacyMode === 'anonymous' ? (
                  <>
                    <MaskIcon className="w-4 h-4 text-comqute-fuchsia" />
                    <span className="text-sm text-comqute-fuchsia">Anonymous</span>
                  </>
                ) : (
                  <>
                    <UserIcon className="w-4 h-4 text-gray-400" />
                    <span className="text-sm text-gray-400">Public</span>
                  </>
                )}
              </div>

              {/* Settings Button */}
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setShowSettings(true)}
                data-testid="leaderboard-settings-btn"
              >
                <SettingsIcon className="w-4 h-4 mr-2" />
                Settings
              </Button>
            </div>
          </div>

          {/* Tab Navigation */}
          <div className="flex gap-2 mt-4 border-b border-comqute-border pb-2 overflow-x-auto whitespace-nowrap">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'flex flex-shrink-0 items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors',
                  activeTab === tab.id
                    ? 'bg-comqute-cyan/20 text-comqute-cyan border border-comqute-cyan/30'
                    : 'text-gray-400 hover:text-white hover:bg-comqute-surface border border-transparent'
                )}
                data-testid={`leaderboard-tab-${tab.id}`}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </div>
        </CardHeader>
      </Card>

      {/* Tab Content */}
      <div className="flex-1">
        {activeTab === 'rankings' && <LeaderboardTable />}
        {activeTab === 'teams' && <TeamLeaderboard />}
        {activeTab === 'history' && <ContributionHistoryChart />}
        {activeTab === 'badges' && <MilestoneBadgesDisplay showAll />}
      </div>

      {/* Settings Modal */}
      {showSettings && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setShowSettings(false)}
          data-testid="settings-modal-backdrop"
        >
          <div className="w-full max-w-md max-h-full" onClick={(e) => e.stopPropagation()}>
            <LeaderboardSettings onClose={() => setShowSettings(false)} />
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Compact Panel Variant (for embedding in dashboard)
// ============================================================================

interface LeaderboardCompactPanelProps {
  className?: string;
  maxItems?: number;
}

export function LeaderboardCompactPanel({ className, maxItems = 5 }: LeaderboardCompactPanelProps) {
  const currentUserRank = useCurrentUserRank();

  return (
    <Card className={cn('flex flex-col', className)} data-testid="leaderboard-compact">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <TrophyIcon className="w-5 h-5 text-yellow-400" />
            <span>Top Contributors</span>
          </CardTitle>
          {currentUserRank && (
            <div className="text-sm">
              <span className="text-gray-400">Your rank: </span>
              <span className="font-bold text-comqute-cyan">#{currentUserRank}</span>
            </div>
          )}
        </div>
      </CardHeader>
      <CardContent className="flex-1">
        <LeaderboardTable showFilters={false} showUserHighlight maxItems={maxItems} />
      </CardContent>
    </Card>
  );
}

// ============================================================================
// Icons
// ============================================================================

function TrophyIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
      <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
      <path d="M4 22h16" />
      <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
      <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
      <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
    </svg>
  );
}

function RankingsIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <rect x="4" y="5" width="4" height="14" rx="1" />
      <rect x="10" y="2" width="4" height="17" rx="1" />
      <rect x="16" y="8" width="4" height="11" rx="1" />
    </svg>
  );
}

function TeamsIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

function HistoryIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <line x1="12" y1="20" x2="12" y2="10" />
      <line x1="18" y1="20" x2="18" y2="4" />
      <line x1="6" y1="20" x2="6" y2="16" />
    </svg>
  );
}

function BadgesIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <circle cx="12" cy="8" r="6" />
      <path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11" />
    </svg>
  );
}

function SettingsIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

function UserIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  );
}

function MaskIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
      <circle cx="12" cy="12" r="10" />
      <path d="M12 17h.01" />
    </svg>
  );
}
