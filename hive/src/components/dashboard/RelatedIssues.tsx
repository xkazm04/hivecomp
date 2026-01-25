/**
 * RelatedIssues Component
 *
 * Displays related issues for a selected alert, showing correlated events
 * within a time window. Implements Datadog-style "Related Issues" section.
 */

import { cn } from '@/lib/cn';
import type {
  RelatedIssuesData,
  RelatedIssue,
  UnifiedAlert,
  AlertSeverity,
} from '@/types/alert-correlation';

// ============================================================================
// Icons
// ============================================================================

function CauseIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M7 16l-4-4m0 0l4-4m-4 4h18"
      />
    </svg>
  );
}

function EffectIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M17 8l4 4m0 0l-4 4m4-4H3"
      />
    </svg>
  );
}

function ConcurrentIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"
      />
    </svg>
  );
}

function SimilarIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
      />
    </svg>
  );
}

function LinkIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"
      />
    </svg>
  );
}

function CloseIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
    </svg>
  );
}

// ============================================================================
// Helper Functions
// ============================================================================

function getRelationshipIcon(relationship: RelatedIssue['relationship']) {
  switch (relationship) {
    case 'cause':
      return CauseIcon;
    case 'effect':
      return EffectIcon;
    case 'concurrent':
      return ConcurrentIcon;
    case 'similar':
      return SimilarIcon;
    default:
      return LinkIcon;
  }
}

function getRelationshipLabel(relationship: RelatedIssue['relationship']): string {
  switch (relationship) {
    case 'cause':
      return 'Potential Cause';
    case 'effect':
      return 'Potential Effect';
    case 'concurrent':
      return 'Concurrent';
    case 'similar':
      return 'Similar';
  }
}

function getRelationshipColor(relationship: RelatedIssue['relationship']): string {
  switch (relationship) {
    case 'cause':
      return 'text-red-400 bg-red-500/20';
    case 'effect':
      return 'text-orange-400 bg-orange-500/20';
    case 'concurrent':
      return 'text-blue-400 bg-blue-500/20';
    case 'similar':
      return 'text-violet-400 bg-violet-500/20';
  }
}

function getSeverityStyles(severity: AlertSeverity) {
  switch (severity) {
    case 'critical':
      return 'border-red-500/30 bg-red-900/20';
    case 'error':
      return 'border-orange-500/30 bg-orange-900/20';
    case 'warning':
      return 'border-amber-500/30 bg-amber-900/20';
    default:
      return 'border-blue-500/30 bg-blue-900/20';
  }
}

function formatTimeOffset(offsetMs: number): string {
  const absOffset = Math.abs(offsetMs);
  const direction = offsetMs < 0 ? 'before' : 'after';

  if (absOffset < 1000) return 'same time';
  if (absOffset < 60000) return `${Math.round(absOffset / 1000)}s ${direction}`;
  if (absOffset < 3600000) return `${Math.round(absOffset / 60000)}m ${direction}`;
  return `${Math.round(absOffset / 3600000)}h ${direction}`;
}

function formatTimeWindow(ms: number): string {
  const minutes = Math.round(ms / 60000);
  if (minutes < 60) return `${minutes} minutes`;
  return `${Math.round(minutes / 60)} hours`;
}

// ============================================================================
// Related Issue Item Component
// ============================================================================

interface RelatedIssueItemProps {
  issue: RelatedIssue;
  onSelect: (alertId: string) => void;
}

function RelatedIssueItem({ issue, onSelect }: RelatedIssueItemProps) {
  const Icon = getRelationshipIcon(issue.relationship);
  const colorClass = getRelationshipColor(issue.relationship);
  const severityClass = getSeverityStyles(issue.alert.severity);

  return (
    <div
      className={cn(
        'p-2.5 rounded-lg border transition-all duration-200',
        'hover:bg-white/5 cursor-pointer',
        severityClass
      )}
      onClick={() => onSelect(issue.alert.id)}
      data-testid={`related-issue-${issue.alert.id}`}
    >
      <div className="flex items-start gap-2">
        {/* Relationship indicator */}
        <div className={cn('p-1 rounded', colorClass)}>
          <Icon className="w-3 h-3" />
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-0.5">
            <span className={cn('px-1.5 py-0.5 rounded text-[9px] font-bold', colorClass)}>
              {getRelationshipLabel(issue.relationship)}
            </span>
            <span className="text-[10px] text-gray-500">
              {formatTimeOffset(issue.timeOffsetMs)}
            </span>
          </div>
          <h4 className="text-fluid-xs font-medium text-white truncate">{issue.alert.title}</h4>
          <p className="text-[10px] text-gray-400 line-clamp-1 mt-0.5">{issue.description}</p>

          {/* Correlation strength indicator */}
          <div className="flex items-center gap-1 mt-1.5">
            <div className="flex-1 h-1 bg-gray-700 rounded-full overflow-hidden">
              <div
                className={cn(
                  'h-full rounded-full transition-all',
                  issue.strength > 0.7
                    ? 'bg-comqute-cyan'
                    : issue.strength > 0.5
                      ? 'bg-amber-400'
                      : 'bg-gray-500'
                )}
                style={{ width: `${issue.strength * 100}%` }}
              />
            </div>
            <span className="text-[9px] text-gray-500">
              {Math.round(issue.strength * 100)}% match
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Primary Alert Card Component
// ============================================================================

interface PrimaryAlertCardProps {
  alert: UnifiedAlert;
}

function PrimaryAlertCard({ alert }: PrimaryAlertCardProps) {
  const severityClass = getSeverityStyles(alert.severity);

  return (
    <div
      className={cn('p-3 rounded-lg border mb-3', severityClass)}
      data-testid="primary-alert-card"
    >
      <div className="flex items-center gap-2 mb-2">
        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-comqute-cyan/20 text-comqute-cyan">
          PRIMARY
        </span>
        <span className="text-[10px] text-gray-500 uppercase">
          {alert.sourceType.replace('-', ' ')}
        </span>
      </div>
      <h3 className="text-fluid-sm font-semibold text-white">{alert.title}</h3>
      <p className="text-fluid-xs text-gray-400 mt-1">{alert.message}</p>
    </div>
  );
}

// ============================================================================
// Main RelatedIssues Component
// ============================================================================

interface RelatedIssuesProps {
  data: RelatedIssuesData;
  onSelectAlert: (alertId: string) => void;
  onClose: () => void;
}

export function RelatedIssues({ data, onSelectAlert, onClose }: RelatedIssuesProps) {
  const { primaryAlert, relatedIssues, timeWindowMs, totalCount, hasMore } = data;

  return (
    <div
      className="bg-comqute-dark/95 backdrop-blur-sm rounded-lg border border-comqute-border p-4"
      data-testid="related-issues-panel"
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <LinkIcon className="w-4 h-4 text-comqute-cyan" />
          <h3 className="text-fluid-sm font-semibold text-white">Related Issues</h3>
          <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-comqute-cyan/20 text-comqute-cyan">
            {totalCount} found
          </span>
        </div>
        <button
          onClick={onClose}
          className="p-1 rounded hover:bg-white/10 transition-colors"
          data-testid="close-related-issues-btn"
        >
          <CloseIcon className="w-4 h-4 text-gray-400" />
        </button>
      </div>

      {/* Time window info */}
      <div className="mb-3 text-[10px] text-gray-500">
        Searching within {formatTimeWindow(timeWindowMs)} window
      </div>

      {/* Primary Alert */}
      <PrimaryAlertCard alert={primaryAlert} />

      {/* Related Issues List */}
      {relatedIssues.length > 0 ? (
        <div className="space-y-2">
          <div className="text-[10px] text-gray-400 font-medium uppercase tracking-wide mb-2">
            Related Events
          </div>
          {relatedIssues.map((issue) => (
            <RelatedIssueItem key={issue.alert.id} issue={issue} onSelect={onSelectAlert} />
          ))}

          {hasMore && (
            <div className="text-center py-2">
              <span className="text-[10px] text-gray-500">
                +{totalCount - relatedIssues.length} more related issues
              </span>
            </div>
          )}
        </div>
      ) : (
        <div className="text-center py-4">
          <p className="text-fluid-xs text-gray-500">No related issues found</p>
          <p className="text-[10px] text-gray-600 mt-1">This alert appears to be isolated</p>
        </div>
      )}

      {/* Relationship Legend */}
      <div className="mt-4 pt-3 border-t border-comqute-border">
        <div className="text-[10px] text-gray-500 font-medium uppercase tracking-wide mb-2">
          Legend
        </div>
        <div className="grid grid-cols-2 gap-2 text-[10px]">
          <div className="flex items-center gap-1.5">
            <CauseIcon className="w-3 h-3 text-red-400" />
            <span className="text-gray-400">Potential Cause</span>
          </div>
          <div className="flex items-center gap-1.5">
            <EffectIcon className="w-3 h-3 text-orange-400" />
            <span className="text-gray-400">Potential Effect</span>
          </div>
          <div className="flex items-center gap-1.5">
            <ConcurrentIcon className="w-3 h-3 text-blue-400" />
            <span className="text-gray-400">Concurrent Event</span>
          </div>
          <div className="flex items-center gap-1.5">
            <SimilarIcon className="w-3 h-3 text-violet-400" />
            <span className="text-gray-400">Similar Issue</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Compact Related Issues Badge Component
// ============================================================================

interface RelatedIssuesBadgeProps {
  count: number;
  onClick: () => void;
}

export function RelatedIssuesBadge({ count, onClick }: RelatedIssuesBadgeProps) {
  if (count === 0) return null;

  return (
    <button
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1 px-1.5 py-0.5 rounded',
        'text-[10px] font-medium',
        'bg-comqute-cyan/20 text-comqute-cyan',
        'hover:bg-comqute-cyan/30 transition-colors'
      )}
      data-testid="related-issues-badge"
    >
      <LinkIcon className="w-3 h-3" />
      <span>{count} related</span>
    </button>
  );
}

export default RelatedIssues;
