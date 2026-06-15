/**
 * Pool Preset Templates
 *
 * Pre-configured pool templates used by CreatePoolModal to give creators
 * a strong starting point instead of a blank canvas. Each preset seeds
 * name placeholder, description scaffold, fee, distribution, reputation,
 * GPU types, required models, and tags — all still editable downstream.
 */

import type { EarningsDistribution, PoolConfig, PoolVisibility } from '@/types/pool';
import { DEFAULT_POOL_CONFIG } from '@/types/pool';

export type PoolPresetId =
  | 'blank'
  | 'casual_sdxl'
  | 'enterprise_sla'
  | 'beginner_friendly'
  | 'flux_specialists'
  | 'public_open';

export interface PoolPreset {
  id: PoolPresetId;
  /** Short display label */
  label: string;
  /** One-line rationale shown under the label */
  rationale: string;
  /** Emoji icon used as a lightweight visual marker */
  icon: string;
  /** Suggested name (used as placeholder, not pre-filled) */
  namePlaceholder: string;
  /** Description scaffold pre-filled into the form (editable) */
  description: string;
  /** Default visibility for this preset */
  visibility: PoolVisibility;
  /** Seed tags */
  tags: string[];
  /** Pool config — merged onto DEFAULT_POOL_CONFIG */
  config: PoolConfig;
}

const weighted = (
  compute: number,
  uptime: number,
  reputation: number
): EarningsDistribution => ({
  type: 'weighted',
  compute_weight: compute,
  uptime_weight: uptime,
  reputation_weight: reputation,
});

/**
 * Available presets. Order matters — first option is the "blank" escape hatch
 * for users who want full manual control.
 */
export const POOL_PRESETS: PoolPreset[] = [
  {
    id: 'blank',
    label: 'Start from scratch',
    rationale: 'Configure every field yourself with sensible defaults.',
    icon: '✍️',
    namePlaceholder: 'My Awesome Pool',
    description: '',
    visibility: 'public',
    tags: [],
    config: { ...DEFAULT_POOL_CONFIG },
  },
  {
    id: 'casual_sdxl',
    label: 'Casual SDXL Farm',
    rationale: 'Low barrier, weekend-warrior friendly — top-earning casual pools follow this shape.',
    icon: '🎨',
    namePlaceholder: 'Weekend SDXL Collective',
    description:
      'A casual pool for SDXL image generation. Bring your gaming rig in the evenings, share earnings fairly, no commitments. We prioritize fun and steady payouts over throughput targets.',
    visibility: 'public',
    tags: ['sdxl', 'casual', 'gaming-gpu'],
    config: {
      ...DEFAULT_POOL_CONFIG,
      pool_fee_percent: 4,
      min_reputation_to_join: 0,
      require_approval: false,
      allowed_gpu_types: ['nvidia'],
      min_vram_gb: 8,
      required_models: ['sdxl-turbo'],
      earnings_distribution: weighted(0.7, 0.2, 0.1),
    },
  },
  {
    id: 'enterprise_sla',
    label: 'Enterprise SLA',
    rationale: 'High-reputation workers, strict uptime — pools with this config earn 40% above median.',
    icon: '🏢',
    namePlaceholder: 'Acme Production Cluster',
    description:
      'Production-grade GPU pool serving enterprise workloads with strict SLAs. We require high uptime, vetted workers, and dedicated hardware. Members receive priority routing for premium jobs.',
    visibility: 'private',
    tags: ['enterprise', 'sla', 'production', 'high-uptime'],
    config: {
      ...DEFAULT_POOL_CONFIG,
      pool_fee_percent: 10,
      min_reputation_to_join: 75,
      require_approval: true,
      allowed_gpu_types: ['nvidia'],
      min_vram_gb: 24,
      required_models: ['sdxl-turbo', 'flux-schnell', 'flux-dev'],
      min_payout_credits: 50,
      earnings_distribution: weighted(0.5, 0.4, 0.1),
    },
  },
  {
    id: 'beginner_friendly',
    label: 'Beginner-friendly',
    rationale: 'Zero requirements, generous to low-rep newcomers — great onboarding ramp.',
    icon: '🌱',
    namePlaceholder: 'New Worker Welcome Pool',
    description:
      'A welcoming pool for workers just getting started on the network. No reputation gates, no GPU restrictions. We help you build a track record so you can graduate to higher-paying pools.',
    visibility: 'public',
    tags: ['beginner', 'no-requirements', 'welcome'],
    config: {
      ...DEFAULT_POOL_CONFIG,
      pool_fee_percent: 2,
      min_reputation_to_join: 0,
      require_approval: false,
      allowed_gpu_types: [],
      min_vram_gb: 4,
      required_models: ['sd-1.5'],
      min_payout_credits: 5,
      earnings_distribution: weighted(0.8, 0.15, 0.05),
    },
  },
  {
    id: 'flux_specialists',
    label: 'High-rep Flux Specialists',
    rationale: 'Curated Flux-only roster — concentrates premium jobs on capable hardware.',
    icon: '⚡',
    namePlaceholder: 'Flux Elite Collective',
    description:
      'An invite-leaning pool of Flux specialists with high-end GPUs and proven reliability. We focus exclusively on Flux Schnell and Flux Dev workloads where quality and speed both matter.',
    visibility: 'public',
    tags: ['flux', 'high-end', 'specialist', 'high-rep'],
    config: {
      ...DEFAULT_POOL_CONFIG,
      pool_fee_percent: 7,
      min_reputation_to_join: 60,
      require_approval: true,
      allowed_gpu_types: ['nvidia'],
      min_vram_gb: 16,
      required_models: ['flux-schnell', 'flux-dev'],
      min_payout_credits: 25,
      earnings_distribution: weighted(0.6, 0.2, 0.2),
    },
  },
  {
    id: 'public_open',
    label: 'Public Open Pool',
    rationale: 'Maximum reach, minimum friction — anyone can join, anyone can leave.',
    icon: '🌐',
    namePlaceholder: 'Open Compute Collective',
    description:
      'A fully open pool with no approval or reputation gates. We aim for maximum participation and equal treatment. Workers are free to come and go — earnings track contribution.',
    visibility: 'public',
    tags: ['open', 'public', 'community'],
    config: {
      ...DEFAULT_POOL_CONFIG,
      pool_fee_percent: 3,
      min_reputation_to_join: 0,
      require_approval: false,
      allowed_gpu_types: [],
      min_vram_gb: 0,
      required_models: [],
      earnings_distribution: weighted(0.6, 0.25, 0.15),
    },
  },
];

export function getPresetById(id: PoolPresetId): PoolPreset {
  return POOL_PRESETS.find((p) => p.id === id) ?? POOL_PRESETS[0];
}
