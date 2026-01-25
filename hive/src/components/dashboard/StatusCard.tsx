import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { StatusIndicator } from '@/components/ui/StatusIndicator';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { useWorkerStore } from '@/stores';
import { formatDuration, formatNumber } from '@/lib/format';
import { useGamingModeCountdown } from '@/hooks/useGamingModeCountdown';

export function StatusCard() {
  const {
    status,
    currentJob,
    imagesGeneratedToday,
    activeTimeTodaySeconds,
    isPaused,
    isGamingMode,
    pause,
    resume,
    enableGamingMode,
    disableGamingMode,
  } = useWorkerStore();

  // Gaming mode countdown
  const { isActive: gamingModeActive, countdown, resumeTime } = useGamingModeCountdown();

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
      enableGamingMode(120); // 2 hours
    }
  };

  const jobProgress = currentJob ? Math.round((currentJob.step / currentJob.totalSteps) * 100) : 0;

  return (
    <Card className="h-full">
      <div className="flex flex-col h-full">
        {/* Status header */}
        <div className="flex items-center justify-between mb-density-md">
          <div className="flex items-center gap-density-sm">
            <span className="text-fluid-sm text-gray-400 uppercase tracking-wide">Status</span>
            <StatusIndicator status={status} size="md" />
          </div>
        </div>

        {/* Progress bar (when working) */}
        {status === 'working' && currentJob && (
          <div className="mb-density-md">
            <ProgressBar value={jobProgress} size="lg" animated />
            <p className="text-fluid-sm text-gray-400 mt-density-xs">Working: {jobProgress}%</p>
          </div>
        )}

        {/* Stats */}
        <div className="flex-1">
          <div className="grid grid-cols-2 gap-density-md mb-density-md">
            <div>
              <p className="text-gray-400 text-fluid-sm">Images today</p>
              <p className="text-fluid-2xl font-bold text-white">
                {formatNumber(imagesGeneratedToday)}
              </p>
            </div>
            <div>
              <p className="text-gray-400 text-fluid-sm">Active time</p>
              <p className="text-fluid-2xl font-bold text-white">
                {formatDuration(activeTimeTodaySeconds)}
              </p>
            </div>
          </div>
        </div>

        {/* Gaming Mode Countdown Display */}
        {gamingModeActive && (
          <div
            className="mb-density-md p-density-sm bg-purple-900/30 border border-purple-500/40 rounded-lg"
            data-testid="status-card-gaming-mode-display"
          >
            <div className="flex items-center gap-2 mb-2">
              <span className="text-lg">🎮</span>
              <span className="text-sm font-medium text-purple-300">Gaming Mode Active</span>
            </div>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-purple-400" data-testid="status-card-countdown-label">
                  Earnings resume in
                </p>
                <p
                  className="text-xl font-bold text-purple-200"
                  data-testid="status-card-countdown-value"
                >
                  {countdown}
                </p>
                <p className="text-xs text-purple-400" data-testid="status-card-resume-time">
                  at {resumeTime}
                </p>
              </div>
              <Button
                variant="danger"
                size="sm"
                onClick={handleGamingMode}
                data-testid="status-card-end-gaming-early-btn"
                aria-label="End gaming mode early"
              >
                End Early
              </Button>
            </div>
          </div>
        )}

        {/* Control buttons */}
        <div className="flex gap-density-xs mt-auto" role="group" aria-label="Worker controls">
          <Button
            variant={isPaused ? 'primary' : 'secondary'}
            onClick={handlePauseToggle}
            className="flex-1"
            data-testid="status-card-pause-toggle-btn"
            aria-label={isPaused ? 'Resume worker' : 'Pause worker'}
            aria-pressed={isPaused}
          >
            {isPaused ? '▶️ Resume' : '⏸️ Pause'}
          </Button>
          {!gamingModeActive && (
            <Button
              variant="secondary"
              onClick={handleGamingMode}
              className="flex-1"
              data-testid="status-card-gaming-mode-btn"
              aria-label="Enable gaming mode"
            >
              🎮 Gaming Mode
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
