import { cn } from '@/lib/cn';
import type { JobFeedback } from '@/types/reputation';
import { formatRelativeTime } from '@/lib/format';

interface FeedbackCardProps {
  feedback: JobFeedback;
  compact?: boolean;
}

/** Render star rating */
function StarRating({ rating }: { rating: number }) {
  return (
    <div className="flex items-center gap-0.5" data-testid="feedback-star-rating">
      {[1, 2, 3, 4, 5].map((star) => (
        <svg
          key={star}
          className={cn(
            'w-4 h-4',
            star <= rating ? 'text-yellow-400 fill-yellow-400' : 'text-gray-600'
          )}
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth="2"
        >
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
        </svg>
      ))}
    </div>
  );
}

export function FeedbackCard({ feedback, compact = false }: FeedbackCardProps) {
  return (
    <div
      className={cn(
        'rounded-lg border border-comqute-border bg-comqute-surface/50',
        compact ? 'p-2' : 'p-3',
        'transition-all duration-200 hover:border-comqute-border/80'
      )}
      data-testid={`feedback-card-${feedback.id}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          {/* Header row */}
          <div className="flex items-center gap-2 mb-1">
            <StarRating rating={feedback.rating} />
            <span className="text-xs text-gray-500">{formatRelativeTime(feedback.timestamp)}</span>
          </div>

          {/* Requester name */}
          <div className="flex items-center gap-2 text-sm">
            <span className="text-gray-300 font-medium truncate">
              {feedback.requesterName || 'Anonymous'}
            </span>
            <span className="text-gray-600">•</span>
            <span className="text-gray-500 text-xs">{feedback.jobType}</span>
          </div>

          {/* Comment */}
          {feedback.comment && !compact && (
            <p className="text-sm text-gray-400 mt-2 line-clamp-2">{feedback.comment}</p>
          )}
        </div>
      </div>
    </div>
  );
}

interface FeedbackListProps {
  feedback: JobFeedback[];
  maxItems?: number;
  compact?: boolean;
  emptyMessage?: string;
}

export function FeedbackList({
  feedback,
  maxItems = 5,
  compact = false,
  emptyMessage = 'No feedback yet',
}: FeedbackListProps) {
  const displayedFeedback = feedback.slice(0, maxItems);

  if (displayedFeedback.length === 0) {
    return (
      <div className="text-center py-6 text-gray-500 text-sm" data-testid="feedback-list-empty">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="space-y-2" data-testid="feedback-list">
      {displayedFeedback.map((fb) => (
        <FeedbackCard key={fb.id} feedback={fb} compact={compact} />
      ))}
      {feedback.length > maxItems && (
        <div className="text-center text-xs text-gray-500 pt-1">
          +{feedback.length - maxItems} more
        </div>
      )}
    </div>
  );
}
