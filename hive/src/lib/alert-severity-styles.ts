/**
 * Shared alert severity → Tailwind class tokens.
 *
 * Previously every alert surface (AlertGroup, ThermalThrottleWarning,
 * BufferOverflowAlert, PredictiveHealthAlert, AvailabilityMismatchAlert)
 * re-derived its own severity → color palette, leading to inconsistent
 * shades (red-500 vs red-600, amber vs orange vs yellow). This module is the
 * single source of truth for that mapping.
 *
 * IMPORTANT (Tailwind v4 JIT): every class string here is a full literal.
 * Do NOT build these with dynamic template literals (e.g. `bg-${color}-500`)
 * — Tailwind's CSS-first JIT only emits utilities whose class strings appear
 * literally in scanned source, so interpolated classes would be purged.
 */

/**
 * Widest alert severity union (matches `AlertSeverity` in
 * `@/types/alert-correlation`). Narrower severity types (e.g. the
 * predictive-health `'warning' | 'critical'`) are assignable to this.
 */
export type SeverityLevel = 'info' | 'warning' | 'error' | 'critical';

/**
 * Canonical severity tokens. Field meanings:
 * - `bg`      : combined surface background + border for inline cards/items
 * - `border`  : border-only (when bg is applied separately)
 * - `text`    : foreground text / icon stroke color
 * - `badge`   : pill background + text for a severity badge
 * - `icon`    : icon tint (kept distinct so callers can vary it from text)
 */
export interface SeverityTokens {
  bg: string;
  border: string;
  text: string;
  badge: string;
  icon: string;
}

/**
 * Severity → tokens. `critical` = red, `error` = orange, `warning` = amber,
 * `info` = blue. These are the most consistent shades drawn from the existing
 * components (AlertGroup's `getSeverityStyles` was used as the canonical set).
 */
export const SEVERITY_TOKENS: Record<SeverityLevel, SeverityTokens> = {
  critical: {
    bg: 'bg-red-900/40 border-red-500/50',
    border: 'border-red-500/50',
    text: 'text-red-400',
    badge: 'bg-red-500/20 text-red-300',
    icon: 'text-red-400',
  },
  error: {
    bg: 'bg-orange-900/30 border-orange-500/40',
    border: 'border-orange-500/40',
    text: 'text-orange-400',
    badge: 'bg-orange-500/20 text-orange-300',
    icon: 'text-orange-400',
  },
  warning: {
    bg: 'bg-amber-900/30 border-amber-500/40',
    border: 'border-amber-500/40',
    text: 'text-amber-400',
    badge: 'bg-amber-500/20 text-amber-300',
    icon: 'text-amber-400',
  },
  info: {
    bg: 'bg-blue-900/30 border-blue-500/40',
    border: 'border-blue-500/40',
    text: 'text-blue-400',
    badge: 'bg-blue-500/20 text-blue-300',
    icon: 'text-blue-400',
  },
};

/**
 * Get the canonical Tailwind token bundle for a severity. Unknown values fall
 * back to `info`.
 */
export function getSeverityTokens(severity: string): SeverityTokens {
  return SEVERITY_TOKENS[severity as SeverityLevel] ?? SEVERITY_TOKENS.info;
}
