import { cn } from '@/lib/cn';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { ReputationTierBadge } from './ReputationTierBadge';
import type {
  ReputationStats,
  WorkerReputationTier,
  ReputationTierConfig,
} from '@/types/reputation';
import { REPUTATION_TIERS } from '@/types/reputation';

interface TierProgressCardProps {
  stats: ReputationStats;
  className?: string;
}

/**
 * Shows reputation tier progression with visual unlock indicators
 * Workers can see current tier, progress to next, and preview locked tiers
 */
export function TierProgressCard({ stats, className }: TierProgressCardProps) {
  const currentTierIndex = REPUTATION_TIERS.findIndex((t) => t.tier === stats.tier);
  const nextTierConfig = REPUTATION_TIERS[currentTierIndex + 1];

  return (
    <div
      className={cn('p-4 rounded-xl bg-comqute-surface border border-comqute-border', className)}
      data-testid="tier-progress-card"
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-semibold text-white">Tier Progress</h3>
        <ReputationTierBadge tier={stats.tier} score={stats.score} size="md" />
      </div>

      {/* Current tier info */}
      <div className="mb-4 p-3 rounded-lg bg-comqute-darker/50 border border-comqute-border/50">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm text-gray-400">Current Score</span>
          <span className="text-2xl font-bold text-white">{stats.score}</span>
        </div>

        {/* Progress to next tier */}
        {nextTierConfig ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-gray-500">Progress to {nextTierConfig.name}</span>
              <span className="text-gray-400">
                {stats.score} / {nextTierConfig.minScore}
              </span>
            </div>
            <ProgressBar
              value={stats.tierProgress}
              max={100}
              color="cyan"
              size="md"
              showLabel={false}
            />
            <div className="text-xs text-gray-500 text-center">
              {nextTierConfig.minScore - stats.score} points to unlock
            </div>
          </div>
        ) : (
          <div className="text-center text-sm text-amber-400 font-medium">
            Maximum tier achieved!
          </div>
        )}
      </div>

      {/* Tier ladder visualization */}
      <div className="space-y-2">
        <div className="text-xs font-medium text-gray-400 mb-3">Tier Ladder</div>
        {REPUTATION_TIERS.map((tier, index) => (
          <TierRow
            key={tier.tier}
            tier={tier}
            isUnlocked={index <= currentTierIndex}
            isCurrent={tier.tier === stats.tier}
            isNext={index === currentTierIndex + 1}
            currentScore={stats.score}
          />
        ))}
      </div>
    </div>
  );
}

interface TierRowProps {
  tier: ReputationTierConfig;
  isUnlocked: boolean;
  isCurrent: boolean;
  isNext: boolean;
  currentScore: number;
}

function TierRow({ tier, isUnlocked, isCurrent, isNext, currentScore }: TierRowProps) {
  return (
    <div
      className={cn(
        'flex items-center gap-3 p-3 rounded-lg border transition-all duration-300',
        isCurrent && 'bg-comqute-cyan/10 border-cyan-500/50',
        isNext && 'bg-comqute-surface/50 border-comqute-border/80',
        !isCurrent && !isNext && isUnlocked && 'bg-comqute-surface/30 border-comqute-border/50',
        !isUnlocked && 'opacity-50 grayscale bg-comqute-darker/30 border-comqute-border/30'
      )}
      data-testid={`tier-row-${tier.tier}`}
    >
      {/* Tier icon/indicator */}
      <div
        className={cn(
          'w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0',
          isUnlocked ? 'bg-gradient-to-br' : 'bg-gray-800'
        )}
        style={
          isUnlocked
            ? { background: `linear-gradient(135deg, ${tier.color}30, ${tier.color}10)` }
            : undefined
        }
      >
        {isUnlocked ? (
          <TierIcon tier={tier.tier} className="w-5 h-5" style={{ color: tier.color }} />
        ) : (
          <LockIcon className="w-4 h-4 text-gray-600" />
        )}
      </div>

      {/* Tier info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span
            className={cn(
              'font-semibold text-sm',
              isCurrent ? 'text-cyan-400' : isUnlocked ? 'text-white' : 'text-gray-500'
            )}
          >
            {tier.name}
          </span>
          {isCurrent && (
            <span className="px-1.5 py-0.5 text-xs bg-cyan-500/20 text-cyan-400 rounded">
              Current
            </span>
          )}
          {isNext && (
            <span className="px-1.5 py-0.5 text-xs bg-amber-500/20 text-amber-400 rounded">
              Next
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 mt-0.5">
          <span className="text-xs text-gray-500">
            {tier.minScore}-{tier.maxScore} pts
          </span>
          {isUnlocked && tier.jobMultiplier > 1 && (
            <span className="text-xs text-green-400">
              +{Math.round((tier.jobMultiplier - 1) * 100)}% earnings
            </span>
          )}
        </div>
      </div>

      {/* Perks preview */}
      <div className="flex-shrink-0">
        {isUnlocked ? (
          <CheckIcon className="w-5 h-5 text-green-400" />
        ) : (
          <div className="text-xs text-gray-500 text-right max-w-[100px]">
            {tier.minScore - currentScore} pts away
          </div>
        )}
      </div>
    </div>
  );
}

// =============================================================================
// Icons
// =============================================================================

function TierIcon({
  tier,
  className,
  style,
}: {
  tier: WorkerReputationTier;
  className?: string;
  style?: React.CSSProperties;
}) {
  switch (tier) {
    case 'newcomer':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <circle cx="12" cy="12" r="10" />
          <path d="M12 8v8M8 12h8" />
        </svg>
      );
    case 'trusted':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      );
    case 'verified':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      );
    case 'expert':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
        </svg>
      );
    case 'elite':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M6 3h12l4 6-10 13L2 9Z" />
          <path d="M11 3 8 9l4 13 4-13-3-6" />
          <path d="M2 9h20" />
        </svg>
      );
  }
}

function LockIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  );
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}
