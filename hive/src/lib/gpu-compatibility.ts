// GPU-Model compatibility mapping based on VRAM

import { MODEL_CATALOG, ModelInfo } from './model-catalog';

export type ModelCompatibility = 'compatible' | 'possible' | 'incompatible';

export interface ModelWithCompatibility extends ModelInfo {
  compatibility: ModelCompatibility;
  compatibilityNote?: string;
}

/**
 * Get all models with their compatibility status for a given VRAM amount
 */
export function getCompatibleModels(vramMb: number): ModelWithCompatibility[] {
  return MODEL_CATALOG.map((model) => {
    let compatibility: ModelCompatibility;
    let note: string | undefined;

    if (vramMb >= model.recommendedVramMb) {
      compatibility = 'compatible';
    } else if (vramMb >= model.minVramMb) {
      compatibility = 'possible';
      note = 'May be slower on your GPU';
    } else {
      compatibility = 'incompatible';
      note = `Requires ${Math.ceil(model.minVramMb / 1024)}GB+ VRAM`;
    }

    return { ...model, compatibility, compatibilityNote: note };
  });
}

/**
 * Get only models that can run on the GPU (compatible or possible)
 */
export function getRunnableModels(vramMb: number): ModelWithCompatibility[] {
  return getCompatibleModels(vramMb).filter((m) => m.compatibility !== 'incompatible');
}

/**
 * Get the recommended model for a GPU
 * Prioritizes: compatible models with best price/demand ratio
 */
export function getRecommendedModel(vramMb: number): ModelWithCompatibility | null {
  const runnable = getRunnableModels(vramMb);
  if (runnable.length === 0) return null;

  // Prefer fully compatible models
  const compatible = runnable.filter((m) => m.compatibility === 'compatible');
  const pool = compatible.length > 0 ? compatible : runnable;

  // Sort by best value: higher price * higher demand
  const sorted = [...pool].sort((a, b) => {
    const aScore = a.pricePerImage * Math.log10(a.weeklyGenerations);
    const bScore = b.pricePerImage * Math.log10(b.weeklyGenerations);
    return bScore - aScore;
  });

  return sorted[0];
}

/**
 * Estimate daily earnings based on GPU capability and compatible models
 */
export function estimateEarnings(vramMb: number): { min: number; max: number } {
  const compatible = getRunnableModels(vramMb);
  if (compatible.length === 0) return { min: 0, max: 0 };

  // Estimate images per hour based on VRAM tier
  const imagesPerHour = vramMb >= 12000 ? 80 : vramMb >= 8000 ? 60 : vramMb >= 6000 ? 45 : 30;

  // Average price from compatible models
  const avgPrice = compatible.reduce((sum, m) => sum + m.pricePerImage, 0) / compatible.length;

  // Assume 8-20 hours of operation per day
  const dailyMin = imagesPerHour * 8 * avgPrice;
  const dailyMax = imagesPerHour * 20 * avgPrice;

  return { min: dailyMin, max: dailyMax };
}

/**
 * Format earnings for display
 */
export function formatEarnings(earnings: { min: number; max: number }): string {
  if (earnings.min === 0 && earnings.max === 0) return '$0';
  return `$${earnings.min.toFixed(2)}-${earnings.max.toFixed(2)}`;
}

/**
 * Get compatibility badge color class
 */
export function getCompatibilityColor(compatibility: ModelCompatibility): string {
  switch (compatibility) {
    case 'compatible':
      return 'text-status-earning'; // green
    case 'possible':
      return 'text-status-paused'; // yellow
    case 'incompatible':
      return 'text-comqute-muted'; // gray
  }
}

/**
 * Get compatibility icon
 */
export function getCompatibilityIcon(compatibility: ModelCompatibility): string {
  switch (compatibility) {
    case 'compatible':
      return '✓';
    case 'possible':
      return '⚠';
    case 'incompatible':
      return '✗';
  }
}
