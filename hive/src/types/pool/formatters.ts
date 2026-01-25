/**
 * Pool Domain - Formatters & Display Helpers
 *
 * This file contains functions for formatting pool data for display.
 */

import type { PoolStatus, PoolVisibility, StatsPeriod, PoolActivityType } from './types';

/**
 * Get a human-readable label for pool status
 */
export function getPoolStatusLabel(status: PoolStatus): string {
  switch (status) {
    case 'active':
      return 'Active';
    case 'paused':
      return 'Paused';
    case 'closed':
      return 'Closed';
    case 'archived':
      return 'Archived';
  }
}

/**
 * Get pool status color for UI
 */
export function getPoolStatusColor(status: PoolStatus): string {
  switch (status) {
    case 'active':
      return 'green';
    case 'paused':
      return 'yellow';
    case 'closed':
      return 'red';
    case 'archived':
      return 'gray';
    default:
      return 'gray';
  }
}

/**
 * Format pool visibility for display
 */
export function formatPoolVisibility(visibility: PoolVisibility): string {
  switch (visibility) {
    case 'public':
      return 'Public';
    case 'private':
      return 'Private';
    case 'hidden':
      return 'Hidden';
    default:
      return 'Unknown';
  }
}

/**
 * Get visibility icon name
 */
export function getVisibilityIcon(visibility: PoolVisibility): string {
  switch (visibility) {
    case 'public':
      return 'globe';
    case 'private':
      return 'lock';
    case 'hidden':
      return 'eye-off';
    default:
      return 'help-circle';
  }
}

/**
 * Format compute time as human-readable string
 */
export function formatComputeTime(seconds: number): string {
  if (seconds < 60) {
    return `${seconds}s`;
  }
  if (seconds < 3600) {
    const mins = Math.floor(seconds / 60);
    return `${mins}m`;
  }
  if (seconds < 86400) {
    const hours = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  }
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
}

/**
 * Format credits as currency-like string
 */
export function formatCredits(credits: number): string {
  return credits.toFixed(2);
}

/**
 * Format credits with symbol
 */
export function formatCreditsWithSymbol(credits: number): string {
  return `${credits.toFixed(2)} cr`;
}

/**
 * Format pool fee percentage
 */
export function formatPoolFee(percent: number): string {
  return `${percent.toFixed(1)}%`;
}

/**
 * Format member count with online count
 */
export function formatMemberCount(total: number, online: number): string {
  return `${online}/${total} online`;
}

/**
 * Format stats period for display
 */
export function formatStatsPeriod(period: StatsPeriod): string {
  switch (period) {
    case 'today':
      return 'Today';
    case 'week':
      return 'This Week';
    case 'month':
      return 'This Month';
    case 'alltime':
      return 'All Time';
    default:
      return 'Unknown';
  }
}

/**
 * Format activity type for display
 */
export function formatActivityType(type: PoolActivityType): string {
  switch (type) {
    case 'member_joined':
      return 'Member Joined';
    case 'member_left':
      return 'Member Left';
    case 'member_removed':
      return 'Member Removed';
    case 'role_changed':
      return 'Role Changed';
    case 'settings_updated':
      return 'Settings Updated';
    case 'earnings_distributed':
      return 'Earnings Distributed';
    case 'milestone_reached':
      return 'Milestone Reached';
    case 'status_changed':
      return 'Status Changed';
    case 'member_started_work':
      return 'Started Working';
    case 'job_completed':
      return 'Job Completed';
    default:
      return 'Unknown Activity';
  }
}

/**
 * Format pool reputation score for display
 */
export function formatPoolReputationScore(score: number): string {
  return `${score}/100`;
}

/**
 * Format uptime percentage
 */
export function formatUptime(percent: number): string {
  return `${percent.toFixed(1)}%`;
}

/**
 * Format response time in milliseconds
 */
export function formatResponseTime(ms: number): string {
  if (ms < 1000) {
    return `${Math.round(ms)}ms`;
  }
  return `${(ms / 1000).toFixed(1)}s`;
}

/**
 * Format timestamp as relative time
 */
export function formatRelativeTime(timestamp: number): string {
  const now = Date.now();
  const diff = now - timestamp;

  if (diff < 60000) {
    return 'Just now';
  }
  if (diff < 3600000) {
    const mins = Math.floor(diff / 60000);
    return `${mins}m ago`;
  }
  if (diff < 86400000) {
    const hours = Math.floor(diff / 3600000);
    return `${hours}h ago`;
  }
  const days = Math.floor(diff / 86400000);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days}d ago`;
  if (days < 30) return `${Math.floor(days / 7)}w ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

/**
 * Format timestamp as date string
 */
export function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}
