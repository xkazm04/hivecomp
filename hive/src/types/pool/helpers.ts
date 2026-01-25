/**
 * Pool Domain - Helper Functions
 *
 * This file contains utility functions for pool operations.
 */

import type { PoolRole, PoolActivityType } from './types';

/**
 * Get a human-readable label for a pool role
 */
export function getPoolRoleLabel(role: PoolRole): string {
  switch (role) {
    case 'owner':
      return 'Owner';
    case 'admin':
      return 'Admin';
    case 'member':
      return 'Member';
  }
}

/**
 * Check if a role has admin privileges
 */
export function hasAdminPrivileges(role: PoolRole): boolean {
  return role === 'owner' || role === 'admin';
}

/**
 * Check if a role can manage members
 */
export function canManageMembers(role: PoolRole): boolean {
  return role === 'owner' || role === 'admin';
}

/**
 * Check if a role can update pool settings
 */
export function canUpdateSettings(role: PoolRole): boolean {
  return role === 'owner' || role === 'admin';
}

/**
 * Check if a role can delete the pool
 */
export function canDeletePool(role: PoolRole): boolean {
  return role === 'owner';
}

/**
 * Check if a role can kick members
 */
export function canKickMembers(role: PoolRole): boolean {
  return role === 'owner' || role === 'admin';
}

/**
 * Check if a role can promote members
 */
export function canPromoteMembers(role: PoolRole): boolean {
  return role === 'owner';
}

/**
 * Get activity type icon name
 */
export function getActivityTypeIcon(type: PoolActivityType): string {
  switch (type) {
    case 'member_joined':
      return 'user-plus';
    case 'member_left':
      return 'user-minus';
    case 'member_removed':
      return 'user-x';
    case 'role_changed':
      return 'shield';
    case 'settings_updated':
      return 'settings';
    case 'earnings_distributed':
      return 'dollar-sign';
    case 'milestone_reached':
      return 'trophy';
    case 'status_changed':
      return 'toggle';
    case 'member_started_work':
      return 'play';
    case 'job_completed':
      return 'check-circle';
  }
}

/**
 * Calculate pool success rate percentage
 */
export function calculatePoolSuccessRate(successful: number, failed: number): number {
  const total = successful + failed;
  if (total === 0) return 0;
  return Math.round((successful / total) * 100);
}

/**
 * Get role priority for sorting (owner > admin > member)
 */
export function getRolePriority(role: PoolRole): number {
  switch (role) {
    case 'owner':
      return 3;
    case 'admin':
      return 2;
    case 'member':
      return 1;
    default:
      return 0;
  }
}

/**
 * Compare roles for sorting
 */
export function compareRoles(a: PoolRole, b: PoolRole): number {
  return getRolePriority(b) - getRolePriority(a);
}
