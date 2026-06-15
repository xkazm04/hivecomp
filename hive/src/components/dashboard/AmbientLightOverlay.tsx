import { useWorkerStore } from '@/stores';
import type { WorkerStatus } from '@/types/worker';

/**
 * Ambient light configuration per status.
 * Each status has a gradient color and optional animation.
 */
const ambientConfig: Record<WorkerStatus, { gradient: string; animate?: boolean }> = {
  working: {
    // Green glow for earning/working status
    gradient: 'from-emerald-500/[0.03] via-emerald-500/[0.015] to-transparent',
    animate: true,
  },
  gaming: {
    // Purple ambient glow for gaming mode
    gradient: 'from-purple-500/[0.03] via-purple-500/[0.015] to-transparent',
    animate: false,
  },
  paused: {
    // Amber tint for paused state
    gradient: 'from-amber-500/[0.03] via-amber-500/[0.015] to-transparent',
    animate: false,
  },
  idle: {
    // Subtle blue for idle/ready state
    gradient: 'from-blue-400/[0.02] via-blue-400/[0.01] to-transparent',
    animate: false,
  },
  initializing: {
    // Gray for initializing
    gradient: 'from-gray-400/[0.02] via-gray-400/[0.01] to-transparent',
    animate: true,
  },
  disabled: {
    // No ambient light for disabled
    gradient: 'from-transparent to-transparent',
    animate: false,
  },
  error: {
    // Red tint for error state
    gradient: 'from-red-500/[0.03] via-red-500/[0.015] to-transparent',
    animate: true,
  },
  constraintviolation: {
    // Orange for constraint violations
    gradient: 'from-orange-400/[0.03] via-orange-400/[0.015] to-transparent',
    animate: true,
  },
  draining: {
    // Amber pulse while draining gracefully
    gradient: 'from-amber-400/[0.03] via-amber-400/[0.015] to-transparent',
    animate: true,
  },
};

/**
 * AmbientLightOverlay - Creates a subtle gradient reflection at the top of the dashboard
 * that reflects the current worker status color.
 *
 * - Working/Earning: Soft green-to-transparent gradient
 * - Gaming mode: Purple ambient glow
 * - Paused: Amber tint
 * - 60px height with 3% max opacity for subtle ambient awareness
 */
export function AmbientLightOverlay() {
  const status = useWorkerStore((s) => s.status);
  const config = ambientConfig[status];

  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[60px] overflow-hidden"
      aria-hidden="true"
      data-testid="ambient-light-overlay"
    >
      {/* Primary gradient layer */}
      <div
        className={`absolute inset-0 bg-gradient-to-b ${config.gradient} transition-all duration-700 ease-in-out`}
        data-testid="ambient-light-gradient"
      />

      {/* Animated pulse layer for active states */}
      {config.animate && (
        <div
          className={`absolute inset-0 bg-gradient-to-b ${config.gradient} animate-pulse opacity-50`}
          data-testid="ambient-light-pulse"
        />
      )}
    </div>
  );
}
