import { StatusIndicator } from '@/components/ui/StatusIndicator';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Button } from '@/components/ui/Button';
import { MorphingNumber } from '@/components/ui/MorphingNumber';
import { ConnectionQualityIndicator } from '@/components/dashboard/ConnectionQualityIndicator';
import {
  useWorkerStore,
  hasActiveJob,
  getJobProgressPercent,
  useOnboardingStore,
  useUserStore,
} from '@/stores';
import { formatNumber } from '@/lib/format';
import { useActivityGlow } from '@/hooks/useActivityGlow';
import { useGamingModeCountdown } from '@/hooks/useGamingModeCountdown';

export function StatusHeader() {
  const workerState = useWorkerStore();
  const {
    status,
    imagesGeneratedToday,
    isPaused,
    isGamingMode,
    pause,
    resume,
    enableGamingMode,
    disableGamingMode,
  } = workerState;

  // Use type-safe selectors for nullable job data
  const hasJob = hasActiveJob(workerState);
  const jobProgress = getJobProgressPercent(workerState);

  // Activity glow based on worker state
  const { glowClass, borderGlowClass, glowState } = useActivityGlow();

  // Gaming mode countdown
  const { isActive: gamingModeActive, countdown, resumeTime } = useGamingModeCountdown();

  const resetOnboarding = useOnboardingStore((s) => s.resetOnboarding);
  const resetUserType = useUserStore((s) => s.resetUserType);

  const handlePauseToggle = () => {
    if (isPaused) {
      resume();
    } else {
      pause();
    }
  };

  const handleGamingMode = () => {
    if (isGamingMode) {
      disableGamingMode();
    } else {
      enableGamingMode(120);
    }
  };

  const handleRestartOnboarding = () => {
    resetOnboarding();
    window.location.reload();
  };

  return (
    <div
      className={`h-12 bg-comqute-card border-b flex items-center px-density-md gap-density-lg transition-all duration-300 ${borderGlowClass} ${glowClass}`}
      role="region"
      aria-label="Worker status controls"
      data-testid="status-header"
      data-glow-state={glowState}
    >
      {/* Status indicator */}
      <div className="flex items-center gap-density-sm" aria-live="polite" aria-atomic="true">
        <StatusIndicator status={status} size="md" />
        <span className="text-fluid-sm font-medium text-comqute-text uppercase tracking-wide">
          {status === 'working' ? 'Earning' : status}
        </span>
      </div>

      {/* Progress bar (when working) */}
      {status === 'working' && hasJob && (
        <div className="flex-1 max-w-xs">
          <ProgressBar value={jobProgress} size="sm" animated />
        </div>
      )}

      {/* Stats */}
      <div className="flex items-center gap-density-md text-fluid-sm">
        <div className="flex items-center gap-density-xs">
          <span className="text-comqute-muted">Images:</span>
          <MorphingNumber
            value={imagesGeneratedToday}
            format={formatNumber}
            className="text-comqute-cyan font-mono font-bold"
            data-testid="images-count-value"
          />
        </div>
      </div>

      {/* Connection Quality Indicator */}
      <ConnectionQualityIndicator />

      {/* Spacer */}
      <div className="flex-1" />

      {/* Control buttons */}
      <div className="flex items-center gap-density-xs" role="group" aria-label="Worker controls">
        <Button
          size="sm"
          variant={isPaused ? 'primary' : 'ghost'}
          onClick={handlePauseToggle}
          data-testid="worker-pause-toggle-btn"
          aria-label={isPaused ? 'Resume worker' : 'Pause worker'}
          aria-pressed={isPaused}
        >
          {isPaused ? 'Resume' : 'Pause'}
        </Button>
        {gamingModeActive ? (
          <div
            className="flex items-center gap-density-sm bg-purple-900/30 border border-purple-500/40 rounded-md px-density-sm py-1"
            data-testid="gaming-mode-active-container"
          >
            <div className="flex flex-col items-start">
              <span
                className="text-[10px] text-purple-300 leading-tight"
                data-testid="gaming-mode-countdown-label"
              >
                Earnings resume in
              </span>
              <span
                className="text-xs font-bold text-purple-200 leading-tight"
                data-testid="gaming-mode-countdown-value"
              >
                {countdown}
              </span>
              <span
                className="text-[10px] text-purple-400 leading-tight"
                data-testid="gaming-mode-resume-time"
              >
                at {resumeTime}
              </span>
            </div>
            <Button
              size="sm"
              variant="danger"
              onClick={handleGamingMode}
              data-testid="gaming-mode-end-early-btn"
              aria-label="End gaming mode early"
            >
              End Early
            </Button>
          </div>
        ) : (
          <Button
            size="sm"
            variant="ghost"
            onClick={handleGamingMode}
            data-testid="gaming-mode-toggle-btn"
            aria-label="Enable gaming mode"
            aria-pressed={false}
          >
            Gaming
          </Button>
        )}

        {/* Divider */}
        <div className="w-px h-6 bg-comqute-border mx-2" aria-hidden="true" />

        {/* Dev tools */}
        <Button
          size="sm"
          variant="ghost"
          onClick={resetUserType}
          className="text-comqute-muted hover:text-comqute-fuchsia transition-colors duration-200"
          data-testid="switch-role-btn"
          aria-label="Switch user role"
        >
          Switch Role
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={handleRestartOnboarding}
          className="text-comqute-muted hover:text-comqute-cyan transition-colors duration-200"
          data-testid="restart-onboarding-btn"
          aria-label="Restart onboarding wizard"
        >
          Restart Onboarding
        </Button>
      </div>
    </div>
  );
}
