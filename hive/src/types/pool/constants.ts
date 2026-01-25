/**
 * Pool Domain - Constants & Default Values
 */

import type { PoolConfig } from './types';

/**
 * Default pool configuration
 */
export const DEFAULT_POOL_CONFIG: PoolConfig = {
  min_reputation_to_join: 0,
  max_members: 0,
  earnings_distribution: {
    type: 'weighted',
    compute_weight: 0.6,
    uptime_weight: 0.25,
    reputation_weight: 0.15,
  },
  pool_fee_percent: 5.0,
  min_payout_credits: 10.0,
  require_approval: false,
  allowed_gpu_types: [],
  min_vram_gb: 0,
  required_models: [],
};

/**
 * Minimum pool fee percentage allowed
 */
export const MIN_POOL_FEE_PERCENT = 0;

/**
 * Maximum pool fee percentage allowed
 */
export const MAX_POOL_FEE_PERCENT = 25;

/**
 * Maximum pool name length
 */
export const MAX_POOL_NAME_LENGTH = 50;

/**
 * Maximum pool description length
 */
export const MAX_POOL_DESCRIPTION_LENGTH = 500;

/**
 * Maximum number of tags per pool
 */
export const MAX_POOL_TAGS = 10;

/**
 * Maximum tag length
 */
export const MAX_TAG_LENGTH = 20;
