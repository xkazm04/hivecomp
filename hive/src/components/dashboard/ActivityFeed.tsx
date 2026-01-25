import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  type CardProminence,
} from '@/components/ui/Card';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { StatusDot } from '@/components/ui/StatusDot';
import { useActivityStore } from '@/stores';
import { formatDistanceToNow } from '@/lib/format';
import { EmptyState } from '@/components/ui/EmptyState';
import { SkeletonActivityFeed } from '@/components/ui/Skeleton';
import { useScrollRevealList } from '@/hooks/useScrollReveal';
import type { ActivityType } from '@/types/activity';
import type { StatusDotVariant } from '@/components/ui/StatusDot';

function getActivityDotVariant(type: ActivityType): StatusDotVariant {
  switch (type) {
    case 'job_completed':
    case 'worker_resumed':
    case 'network_connected':
      return 'green';
    case 'job_started':
    case 'worker_paused':
      return 'amber';
    case 'job_failed':
    case 'network_disconnected':
      return 'red';
    case 'model_downloaded':
      return 'cyan';
    case 'status_change':
    default:
      return 'gray';
  }
}

interface ActivityFeedProps {
  prominence?: CardProminence;
}

export function ActivityFeed({ prominence }: ActivityFeedProps) {
  const { activities } = useActivityStore();
  const [focusedIndex, setFocusedIndex] = useState<number>(-1);
  const [isInitializing, setIsInitializing] = useState(true);
  const listRef = useRef<HTMLDivElement>(null);
  const { registerItem, getItemStyle } = useScrollRevealList({
    threshold: 0.1,
    staggerDelay: 30,
  });

  // Brief initial loading state for smoother appearance
  useEffect(() => {
    const timer = setTimeout(() => {
      setIsInitializing(false);
    }, 800);
    return () => clearTimeout(timer);
  }, []);

  // Show actual activities only - no mock data
  const visibleActivities = activities.slice(0, 10);
  const hasActivities = activities.length > 0;

  // Determine activity status for header
  const activityStatus = useMemo(() => {
    if (!hasActivities) return 'idle';
    const recentActivity = activities[0];
    if (recentActivity?.type === 'job_started') return 'processing';
    if (recentActivity?.type === 'job_failed') return 'error';
    return 'active';
  }, [activities, hasActivities]);

  // Handle arrow key navigation within the activity list
  const handleListKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const items = visibleActivities;
      if (items.length === 0) return;

      let newIndex = focusedIndex;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        newIndex = focusedIndex < items.length - 1 ? focusedIndex + 1 : 0;
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        newIndex = focusedIndex > 0 ? focusedIndex - 1 : items.length - 1;
      } else if (e.key === 'Home') {
        e.preventDefault();
        newIndex = 0;
      } else if (e.key === 'End') {
        e.preventDefault();
        newIndex = items.length - 1;
      }

      if (newIndex !== focusedIndex) {
        setFocusedIndex(newIndex);
        // Focus the new item
        const itemElements =
          listRef.current?.querySelectorAll<HTMLDivElement>('[data-activity-item]');
        itemElements?.[newIndex]?.focus();
      }
    },
    [focusedIndex, visibleActivities]
  );

  // Handle focus entering the list
  const handleItemFocus = useCallback((index: number) => {
    setFocusedIndex(index);
  }, []);

  return (
    <Card
      className="h-full flex flex-col"
      prominence={prominence}
      data-testid="activity-feed"
      role="complementary"
      aria-label="Live activity feed"
      aria-roledescription="activity-feed"
    >
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-fluid-base">Live Activity</CardTitle>
      </CardHeader>
      <CardContent className="flex-1 overflow-hidden">
        {isInitializing ? (
          <SkeletonActivityFeed />
        ) : hasActivities ? (
          <>
            <SectionHeader
              label={`Recent (${visibleActivities.length})`}
              status={activityStatus}
              align="left"
              compact
            />
            <div
              ref={listRef}
              className="space-y-0.5 overflow-y-auto pr-1 scrollbar-thin max-h-[calc(100%-2rem)]"
              role="list"
              aria-label="Activity feed"
              onKeyDown={handleListKeyDown}
              data-testid="activity-feed-list"
            >
              {visibleActivities.map((activity, index) => (
                <div
                  key={activity.id}
                  ref={registerItem(activity.id, index)}
                  data-activity-item
                  data-testid={`activity-item-${activity.id}`}
                  tabIndex={0}
                  role="listitem"
                  onFocus={() => handleItemFocus(index)}
                  className={`flex items-center gap-1.5 py-1 px-1.5 rounded transition-all duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-cyan-500 hover:bg-gray-800/30 ${focusedIndex === index ? 'bg-cyan-500/5' : ''}`}
                  style={getItemStyle(activity.id)}
                >
                  <StatusDot variant={getActivityDotVariant(activity.type)} size="sm" />
                  <span className="text-[10px] text-gray-600 font-mono w-8 flex-shrink-0">
                    {formatDistanceToNow(activity.timestamp)}
                  </span>
                  <span className="text-[11px] text-gray-400 line-clamp-1 min-w-0">
                    {activity.message}
                  </span>
                </div>
              ))}
            </div>
          </>
        ) : (
          <EmptyState
            variant="activity"
            title="No activity yet"
            description="Start your worker to process jobs and see real-time updates here."
          />
        )}
      </CardContent>
    </Card>
  );
}
