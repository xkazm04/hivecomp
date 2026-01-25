import { useEffect, useMemo } from 'react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  type CardProminence,
} from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import {
  useUptimeSLAStore,
  getGradeColor,
  getGradeBgColor,
  getGradeBorderColor,
  getGradeLabel,
  formatUptimePercent,
  formatStreakDays,
  type ReliabilityGrade,
} from '@/stores/uptime-sla-store';
import { createLogger } from '@/lib/logger';

const logger = createLogger('UptimeSLAPanel');

// ============================================================================
// Sub-components
// ============================================================================

/** Reliability grade badge */
function GradeBadge({ grade }: { grade: ReliabilityGrade }) {
  const colorClass = getGradeColor(grade);
  const bgClass = getGradeBgColor(grade);
  const borderClass = getGradeBorderColor(grade);
  const label = getGradeLabel(grade);

  return (
    <span
      className={`px-3 py-1 rounded-full text-fluid-sm font-bold border ${colorClass} ${bgClass} ${borderClass}`}
      data-testid="uptime-grade-badge"
    >
      {grade} - {label}
    </span>
  );
}

/** Large uptime percentage display */
function UptimePercentDisplay({ percent, grade }: { percent: number; grade: ReliabilityGrade }) {
  const colorClass = getGradeColor(grade);

  return (
    <div className="text-center py-4" data-testid="uptime-percent-display">
      <div className={`text-4xl font-bold font-mono ${colorClass}`}>
        {formatUptimePercent(percent)}
      </div>
      <div className="text-gray-400 text-fluid-sm mt-1">Monthly Uptime</div>
    </div>
  );
}

/** Streak counter with flame icon */
function StreakCounter({
  currentStreak,
  longestStreak,
}: {
  currentStreak: number;
  longestStreak: number;
}) {
  const isActiveStreak = currentStreak > 0;
  const isLongestStreak = currentStreak === longestStreak && currentStreak > 0;

  return (
    <div
      className="flex items-center justify-between py-2 px-3 rounded-lg bg-hive-surface/50"
      data-testid="uptime-streak-counter"
    >
      <div className="flex items-center gap-density-xs">
        {/* Flame icon */}
        <svg
          viewBox="0 0 24 24"
          className={`w-5 h-5 ${isActiveStreak ? 'text-orange-400' : 'text-gray-500'}`}
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M12 2c.6 0 1.1.4 1.4.9l.1.2c.8 1.4 1.5 2.8 2 4.4.6 1.7.9 3.6.9 5.5 0 4.4-3.6 8-8 8s-8-3.6-8-8c0-1.9.3-3.8.9-5.5.5-1.6 1.2-3 2-4.4l.1-.2c.3-.5.8-.9 1.4-.9.6 0 1.1.4 1.4.9l.1.2c.3.5.5 1.1.7 1.6.2.6.4 1.1.6 1.7.2-.6.4-1.1.6-1.7.2-.5.4-1.1.7-1.6l.1-.2c.3-.5.8-.9 1.4-.9z" />
        </svg>
        <div>
          <div className={`font-medium ${isActiveStreak ? 'text-white' : 'text-gray-400'}`}>
            {formatStreakDays(currentStreak)}
          </div>
          <div className="text-fluid-xs text-gray-500">
            {isLongestStreak ? 'Personal Best!' : `Best: ${formatStreakDays(longestStreak)}`}
          </div>
        </div>
      </div>
      {isActiveStreak && <div className="text-fluid-xs text-orange-400 font-medium">ACTIVE</div>}
    </div>
  );
}

/** Priority access indicator */
function PriorityAccessBadge({
  hasPriority,
  threshold,
}: {
  hasPriority: boolean;
  threshold: number;
}) {
  return (
    <div
      className={`flex items-center justify-between py-2 px-3 rounded-lg border ${
        hasPriority ? 'bg-cyan-500/10 border-cyan-500/30' : 'bg-hive-surface/50 border-hive-border'
      }`}
      data-testid="uptime-priority-access"
    >
      <div className="flex items-center gap-density-xs">
        {/* Crown/Star icon for priority */}
        <svg
          viewBox="0 0 24 24"
          className={`w-5 h-5 ${hasPriority ? 'text-cyan-400' : 'text-gray-500'}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
        </svg>
        <div>
          <div className={`font-medium ${hasPriority ? 'text-cyan-400' : 'text-gray-400'}`}>
            Priority Job Access
          </div>
          <div className="text-fluid-xs text-gray-500">
            {hasPriority ? 'Unlocked' : `Requires ${threshold}%+ uptime`}
          </div>
        </div>
      </div>
      {hasPriority && (
        <svg
          viewBox="0 0 24 24"
          className="w-5 h-5 text-cyan-400"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <polyline points="20 6 9 17 4 12" />
        </svg>
      )}
    </div>
  );
}

/** Uptime history mini chart (last 7 days) */
function UptimeHistoryChart({
  records,
}: {
  records: Array<{ date: string; hoursOnline: number; totalHours: number; wasOnline: boolean }>;
}) {
  // Get last 7 days
  const last7Days = useMemo(() => {
    const today = new Date();
    const days: Array<{ date: string; percent: number; wasOnline: boolean }> = [];

    for (let i = 6; i >= 0; i--) {
      const date = new Date(today);
      date.setDate(date.getDate() - i);
      const dateStr = date.toISOString().split('T')[0];

      const record = records.find((r) => r.date === dateStr);
      if (record) {
        days.push({
          date: dateStr,
          percent: record.totalHours > 0 ? (record.hoursOnline / record.totalHours) * 100 : 0,
          wasOnline: record.wasOnline,
        });
      } else {
        days.push({
          date: dateStr,
          percent: 0,
          wasOnline: false,
        });
      }
    }

    return days;
  }, [records]);

  const dayLabels = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

  return (
    <div className="mt-3 pt-3 border-t border-hive-border" data-testid="uptime-history-chart">
      <div className="text-fluid-xs text-gray-400 mb-2">Last 7 Days</div>
      <div className="flex justify-between gap-1">
        {last7Days.map((day, index) => {
          const dayOfWeek = new Date(day.date).getDay();
          const barColor =
            day.percent >= 99
              ? 'bg-emerald-500'
              : day.percent >= 90
                ? 'bg-green-500'
                : day.percent >= 80
                  ? 'bg-yellow-500'
                  : day.percent > 0
                    ? 'bg-orange-500'
                    : 'bg-gray-600';

          return (
            <div key={day.date} className="flex-1 flex flex-col items-center gap-1">
              {/* Bar */}
              <div className="w-full h-12 bg-hive-surface rounded relative overflow-hidden">
                <div
                  className={`absolute bottom-0 w-full ${barColor} transition-all duration-300`}
                  style={{ height: `${Math.min(day.percent, 100)}%` }}
                />
              </div>
              {/* Day label */}
              <span className="text-[10px] text-gray-500">{dayLabels[dayOfWeek]}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Metric row component */
function MetricRow({
  label,
  value,
  valueColor,
}: {
  label: string;
  value: string;
  valueColor?: string;
}) {
  return (
    <div className="flex justify-between items-center py-1">
      <span className="text-gray-400 text-fluid-sm">{label}</span>
      <span className={`font-mono text-fluid-sm ${valueColor || 'text-white'}`}>{value}</span>
    </div>
  );
}

// ============================================================================
// Main Component
// ============================================================================

interface UptimeSLAPanelProps {
  prominence?: CardProminence;
}

export function UptimeSLAPanel({ prominence }: UptimeSLAPanelProps) {
  const {
    isOnline,
    currentStreak,
    longestStreak,
    todayHoursOnline,
    thisWeekHoursOnline,
    monthlyUptimePercent,
    reliabilityGrade,
    hasPriorityAccess,
    priorityAccessThreshold,
    dailyRecords,
    isLoading,
    fetchUptimeStats,
    calculateMonthlyStats,
  } = useUptimeSLAStore();

  // Fetch stats on mount and periodically
  useEffect(() => {
    fetchUptimeStats().catch((err) => logger.error('Failed to fetch uptime stats:', err));

    // Recalculate stats every minute
    const interval = setInterval(() => {
      calculateMonthlyStats();
    }, 60 * 1000);

    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Format hours with appropriate precision
  const formatHours = (hours: number): string => {
    if (hours < 1) return `${Math.round(hours * 60)}m`;
    if (hours < 10) return `${hours.toFixed(1)}h`;
    return `${Math.round(hours)}h`;
  };

  return (
    <Card
      className="h-full"
      prominence={prominence}
      data-testid="uptime-sla-panel"
      role="region"
      aria-label="Uptime SLA tracking"
      aria-live="polite"
    >
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          <div className="flex items-center gap-density-xs">
            <span>Uptime SLA</span>
            {/* Online status dot */}
            <span
              className={`w-2 h-2 rounded-full ${
                isOnline ? 'bg-green-400 animate-pulse' : 'bg-gray-500'
              }`}
              title={isOnline ? 'Online' : 'Offline'}
            />
          </div>
          <GradeBadge grade={reliabilityGrade} />
        </CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <Spinner size="md" />
            <span className="ml-2 text-gray-400">Loading stats...</span>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Main uptime percentage */}
            <UptimePercentDisplay percent={monthlyUptimePercent} grade={reliabilityGrade} />

            {/* Streak counter */}
            <StreakCounter currentStreak={currentStreak} longestStreak={longestStreak} />

            {/* Priority access status */}
            <PriorityAccessBadge
              hasPriority={hasPriorityAccess}
              threshold={priorityAccessThreshold}
            />

            {/* Quick stats */}
            <div className="border-t border-hive-border pt-3 space-y-1">
              <MetricRow
                label="Today"
                value={formatHours(todayHoursOnline)}
                valueColor={todayHoursOnline >= 20 ? 'text-green-400' : 'text-white'}
              />
              <MetricRow
                label="This Week"
                value={formatHours(thisWeekHoursOnline)}
                valueColor={thisWeekHoursOnline >= 140 ? 'text-green-400' : 'text-white'}
              />
            </div>

            {/* History chart */}
            <UptimeHistoryChart records={dailyRecords} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
