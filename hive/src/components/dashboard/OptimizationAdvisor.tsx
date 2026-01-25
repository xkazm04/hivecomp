import { useMemo } from 'react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  type CardProminence,
} from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { useBenchmarkStore, getEstimatedImprovement } from '@/stores';
import { cn } from '@/lib/cn';
import type { OptimizationTip, OptimizationCategory, TipSeverity } from '@/types/benchmark';

const categoryIcons: Record<OptimizationCategory, React.ReactNode> = {
  driver: (
    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
      <line x1="8" y1="21" x2="16" y2="21" />
      <line x1="12" y1="17" x2="12" y2="21" />
    </svg>
  ),
  power: (
    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
    </svg>
  ),
  thermal: (
    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z" />
    </svg>
  ),
  settings: (
    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  ),
  hardware: (
    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="4" y="4" width="16" height="16" rx="2" ry="2" />
      <rect x="9" y="9" width="6" height="6" />
      <line x1="9" y1="1" x2="9" y2="4" />
      <line x1="15" y1="1" x2="15" y2="4" />
      <line x1="9" y1="20" x2="9" y2="23" />
      <line x1="15" y1="20" x2="15" y2="23" />
      <line x1="20" y1="9" x2="23" y2="9" />
      <line x1="20" y1="14" x2="23" y2="14" />
      <line x1="1" y1="9" x2="4" y2="9" />
      <line x1="1" y1="14" x2="4" y2="14" />
    </svg>
  ),
};

const severityStyles: Record<TipSeverity, { bg: string; border: string; icon: string }> = {
  critical: {
    bg: 'bg-status-error/10',
    border: 'border-status-error/30',
    icon: 'text-status-error',
  },
  warning: {
    bg: 'bg-status-paused/10',
    border: 'border-status-paused/30',
    icon: 'text-status-paused',
  },
  info: {
    bg: 'bg-cyan-500/10',
    border: 'border-cyan-500/30',
    icon: 'text-cyan-400',
  },
};

const severityPriority: Record<TipSeverity, number> = {
  critical: 0,
  warning: 1,
  info: 2,
};

interface TipCardProps {
  tip: OptimizationTip;
  onDismiss: (tipId: string) => void;
}

function TipCard({ tip, onDismiss }: TipCardProps) {
  const styles = severityStyles[tip.severity];

  const handleActionClick = () => {
    if (tip.action_url) {
      window.open(tip.action_url, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <div
      className={cn(
        'rounded-lg border p-3 transition-all duration-300',
        styles.bg,
        styles.border,
        tip.is_addressed && 'opacity-50'
      )}
      data-testid={`optimization-tip-${tip.id}`}
    >
      <div className="flex items-start gap-3">
        {/* Category Icon */}
        <div className={cn('flex-shrink-0 mt-0.5', styles.icon)}>{categoryIcons[tip.category]}</div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <h4 className="text-sm font-medium text-white truncate">{tip.title}</h4>
            {tip.estimated_improvement_percent && (
              <span className="text-xs text-status-earning bg-status-earning/20 px-1.5 py-0.5 rounded">
                +{tip.estimated_improvement_percent}%
              </span>
            )}
          </div>
          <p className="text-xs text-comqute-muted line-clamp-2">{tip.description}</p>

          {/* Actions */}
          <div className="flex items-center gap-2 mt-2">
            {tip.action_url && (
              <Button
                size="sm"
                variant="secondary"
                onClick={handleActionClick}
                className="text-xs py-1 px-2 h-auto"
                data-testid={`tip-action-btn-${tip.id}`}
              >
                <svg
                  className="w-3 h-3 mr-1"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                  <polyline points="15 3 21 3 21 9" />
                  <line x1="10" y1="14" x2="21" y2="3" />
                </svg>
                Fix Now
              </Button>
            )}
            {!tip.is_addressed && (
              <button
                onClick={() => onDismiss(tip.id)}
                className="text-xs text-comqute-muted hover:text-white transition-colors"
                data-testid={`tip-dismiss-btn-${tip.id}`}
              >
                Dismiss
              </button>
            )}
          </div>
        </div>

        {/* Severity Badge */}
        <div className={cn('flex-shrink-0', styles.icon)}>
          {tip.severity === 'critical' && (
            <svg
              className="w-4 h-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
          )}
          {tip.severity === 'warning' && (
            <svg
              className="w-4 h-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
          )}
          {tip.severity === 'info' && (
            <svg
              className="w-4 h-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="16" x2="12" y2="12" />
              <line x1="12" y1="8" x2="12.01" y2="8" />
            </svg>
          )}
        </div>
      </div>
    </div>
  );
}

interface OptimizationAdvisorProps {
  prominence?: CardProminence;
}

export function OptimizationAdvisor({ prominence }: OptimizationAdvisorProps) {
  const { tips, isLoadingTips, dismissTip, currentResult } = useBenchmarkStore();
  const estimatedImprovement = useBenchmarkStore(getEstimatedImprovement);

  // Sort tips by severity and filter unaddressed
  const sortedTips = useMemo(() => {
    return [...tips]
      .filter((tip) => !tip.is_addressed)
      .sort((a, b) => severityPriority[a.severity] - severityPriority[b.severity]);
  }, [tips]);

  const criticalCount = sortedTips.filter((t) => t.severity === 'critical').length;
  const warningCount = sortedTips.filter((t) => t.severity === 'warning').length;

  // Don't render if no benchmark has been run
  if (!currentResult && tips.length === 0) {
    return null;
  }

  return (
    <Card
      className="h-full flex flex-col"
      prominence={prominence}
      data-testid="optimization-advisor-panel"
      role="region"
      aria-label="GPU optimization recommendations"
      aria-roledescription="optimization-advisor"
    >
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-fluid-base">
            <svg
              className="w-5 h-5 text-status-earning"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
              <polyline points="22 4 12 14.01 9 11.01" />
            </svg>
            Optimization Tips
          </CardTitle>
          {estimatedImprovement > 0 && (
            <span
              className="text-xs text-status-earning bg-status-earning/20 px-2 py-0.5 rounded-full"
              data-testid="total-improvement-badge"
            >
              +{estimatedImprovement}% potential
            </span>
          )}
        </div>
      </CardHeader>
      <CardContent className="flex-1 flex flex-col overflow-hidden">
        {/* Summary Bar */}
        {(criticalCount > 0 || warningCount > 0) && (
          <div className="flex items-center gap-3 mb-3 text-xs">
            {criticalCount > 0 && (
              <span className="flex items-center gap-1 text-status-error">
                <span className="w-2 h-2 rounded-full bg-status-error" />
                {criticalCount} critical
              </span>
            )}
            {warningCount > 0 && (
              <span className="flex items-center gap-1 text-status-paused">
                <span className="w-2 h-2 rounded-full bg-status-paused" />
                {warningCount} warning
              </span>
            )}
          </div>
        )}

        {/* Tips List */}
        {isLoadingTips ? (
          <div className="flex-1 flex items-center justify-center">
            <div className="animate-spin w-6 h-6 border-2 border-cyan-400 border-t-transparent rounded-full" />
          </div>
        ) : sortedTips.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center">
            <svg
              className="w-10 h-10 text-status-earning mb-2"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
              <polyline points="22 4 12 14.01 9 11.01" />
            </svg>
            <p className="text-white text-sm font-medium">All Optimized!</p>
            <p className="text-comqute-muted text-xs mt-1">
              Your GPU is running at optimal settings
            </p>
          </div>
        ) : (
          <div
            className="flex-1 space-y-2 overflow-y-auto pr-1 custom-scrollbar"
            data-testid="optimization-tips-list"
          >
            {sortedTips.map((tip) => (
              <TipCard key={tip.id} tip={tip} onDismiss={dismissTip} />
            ))}
          </div>
        )}

        {/* Before/After Comparison (if improvement available) */}
        {currentResult && estimatedImprovement > 0 && (
          <div
            className="mt-3 pt-3 border-t border-hive-border"
            data-testid="before-after-comparison"
          >
            <p className="text-xs text-comqute-muted mb-2 uppercase tracking-wider">
              Potential Impact
            </p>
            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="bg-hive-dark rounded-lg p-2">
                <p className="text-xs text-comqute-muted">Current</p>
                <p className="text-lg font-bold text-white tabular-nums">
                  {currentResult.estimated_images_per_hour.toLocaleString()}
                </p>
                <p className="text-xs text-comqute-muted">img/hr</p>
              </div>
              <div className="bg-status-earning/10 border border-status-earning/30 rounded-lg p-2">
                <p className="text-xs text-status-earning">After Optimizing</p>
                <p className="text-lg font-bold text-status-earning tabular-nums">
                  {Math.round(
                    currentResult.estimated_images_per_hour * (1 + estimatedImprovement / 100)
                  ).toLocaleString()}
                </p>
                <p className="text-xs text-status-earning">img/hr</p>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
