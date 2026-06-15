import { useEffect, useState } from 'react';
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
  useJobStore,
} from '@/stores';
import { formatNumber } from '@/lib/format';
import { useActivityGlow } from '@/hooks/useActivityGlow';
import { useGamingModeCountdown } from '@/hooks/useGamingModeCountdown';

function formatEtaSeconds(secondsRemaining: number): string {
  const s = Math.max(0, Math.ceil(secondsRemaining));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  if (mins > 0) {
    return `${mins}m ${secs}s`;
  }
  return `${secs}s`;
}

export function StatusHeader() {
  const workerState = useWorkerStore();
  const {
    status,
    imagesGeneratedToday,
    isPaused,
    isGamingMode,
    isDraining,
    drainStartedAt,
    drainTimeoutSeconds,
    pause,
    resume,
    enableGamingMode,
    disableGamingMode,
    startDrain,
    cancelDrain,
  } = workerState;

  const jobStartedAt = useJobStore((s) => s.jobStartedAt);
  const currentJob = useJobStore((s) => s.currentJob);

  const hasJob = hasActiveJob(workerState);
  const jobProgress = getJobProgressPercent(workerState);

  const { glowClass, borderGlowClass, glowState } = useActivityGlow();
  const { isActive: gamingModeActive, countdown, resumeTime } = useGamingModeCountdown();

  const resetOnboarding = useOnboardingStore((s) => s.resetOnboarding);
  const resetUserType = useUserStore((s) => s.resetUserType);

  const [, setTickNow] = useState(Date.now());
  useEffect(() => {
    if (!isDraining) return;
    const id = window.setInterval(() => setTickNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isDraining]);

  const drainEtaSeconds = (() => {
    if (!isDraining || drainTimeoutSeconds === null) return null;
    const reference = jobStartedAt ?? drainStartedAt ?? Date.now();
    const elapsed = (Date.now() - reference) / 1000;
    return drainTimeoutSeconds - elapsed;
  })();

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

  const handleDrain = () => {
    if (isDraining) {
      cancelDrain();
      return;
    }
    const timeoutSeconds = currentJob?.timeout_seconds ?? 300;
    startDrain(timeoutSeconds);
  };

  const handleRestartOnboarding = () => {
    resetOnboarding();
    window.location.reload();
  };

  const canDrain = status !== 'disabled' && status !== 'error';

  return (
    <div
      className={`bg-comqute-card border-b transition-all duration-300 ${borderGlowClass} ${glowClass}`}
      role="region"
      aria-label="Worker status controls"
      data-testid="status-header"
      data-glow-state={glowState}
    >
      <div className="h-12 flex items-center px-density-md gap-density-lg">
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
            disabled={isDraining}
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
              disabled={isDraining}
              data-testid="gaming-mode-toggle-btn"
              aria-label="Enable gaming mode"
              aria-pressed={false}
            >
              Gaming
            </Button>
          )}

          {/* Drain button - safe shutdown */}
          <Button
            size="sm"
            variant={isDraining ? 'danger' : 'ghost'}
            onClick={handleDrain}
            disabled={!canDrain}
            data-testid="worker-drain-toggle-btn"
            aria-label={isDraining ? 'Cancel drain' : 'Drain worker for safe shutdown'}
            aria-pressed={isDraining}
            title={
              isDraining
                ? 'Cancel drain and accept new jobs again'
                : 'Stop accepting new jobs; finish current one then go offline'
            }
          >
            {isDraining ? 'Cancel Drain' : 'Drain'}
          </Button>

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

      {/* Drain banner - shown below the controls when draining */}
      {isDraining && (
        <div
          className="flex items-center gap-density-md px-density-md py-2 bg-amber-900/30 border-t border-amber-500/40 text-amber-100 text-fluid-sm"
          role="status"
          aria-live="polite"
          data-testid="drain-banner"
        >
          <span className="font-semibold" data-testid="drain-banner-title">
            Draining for safe shutdown
          </span>
          {hasJob ? (
            <>
              <span className="text-amber-200/80">
                Finishing current job, no new ones will be accepted.
              </span>
              {drainEtaSeconds !== null && (
                <span
                  className="font-mono text-amber-200"
                  data-testid="drain-banner-eta"
                >
                  ETA ≤ {formatEtaSeconds(drainEtaSeconds)}
                </span>
              )}
            </>
          ) : (
            <span className="text-amber-200/80">No job in flight — going offline now.</span>
          )}
        </div>
      )}
    </div>
  );
}
