import { useEffect, useState, useCallback } from 'react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  type CardProminence,
} from '@/components/ui/Card';
import { useOpportunityStore, useWorkerStore, formatRate } from '@/stores';
import type { SmartSchedulerConfig } from '@/types/opportunity';

function ToggleSwitch({
  enabled,
  onChange,
  label,
  description,
  testId,
}: {
  enabled: boolean;
  onChange: (enabled: boolean) => void;
  label: string;
  description?: string;
  testId: string;
}) {
  return (
    <div className="flex items-center justify-between py-2">
      <div>
        <div className="text-fluid-sm text-white">{label}</div>
        {description && <div className="text-[10px] text-gray-500">{description}</div>}
      </div>
      <button
        onClick={() => onChange(!enabled)}
        className={`
          relative inline-flex h-5 w-9 items-center rounded-full transition-colors
          ${enabled ? 'bg-comqute-cyan' : 'bg-gray-600'}
        `}
        data-testid={testId}
      >
        <span
          className={`
            inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform
            ${enabled ? 'translate-x-5' : 'translate-x-0.5'}
          `}
        />
      </button>
    </div>
  );
}

function GamingDetectionCard() {
  const { gamingDetection, fetchGamingDetection } = useOpportunityStore();
  const { enableGamingMode, status: workerStatus } = useWorkerStore();

  useEffect(() => {
    fetchGamingDetection();
    const interval = setInterval(fetchGamingDetection, 30000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!gamingDetection) return null;

  const handleScheduleResume = () => {
    if (gamingDetection.suggestedResumeAt) {
      // Enable gaming mode until suggested time
      const now = Date.now();
      const durationMinutes = Math.ceil((gamingDetection.suggestedResumeAt - now) / 60000);
      enableGamingMode(durationMinutes);
    }
  };

  if (gamingDetection.isGaming) {
    return (
      <div
        className="bg-gradient-to-r from-purple-900/30 to-purple-800/20 rounded-lg p-3 border border-purple-500/30"
        data-testid="gaming-detected-card"
      >
        <div className="flex items-center gap-2 mb-2">
          <svg
            className="w-5 h-5 text-purple-400"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M15 5v2m0 4v2m0 4v2M5 5a2 2 0 00-2 2v3a2 2 0 110 4v3a2 2 0 002 2h14a2 2 0 002-2v-3a2 2 0 110-4V7a2 2 0 00-2-2H5z"
            />
          </svg>
          <span className="text-fluid-sm font-medium text-purple-300">Gaming Detected</span>
        </div>

        {gamingDetection.detectedApp && (
          <div className="text-xs text-gray-400 mb-2">
            Running: <span className="text-white">{gamingDetection.detectedApp}</span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 text-xs mb-3">
          <div>
            <span className="text-gray-500">GPU Usage</span>
            <div className="text-white font-medium">
              {gamingDetection.gpuUsagePercent.toFixed(0)}%
            </div>
          </div>
          <div>
            <span className="text-gray-500">Memory</span>
            <div className="text-white font-medium">
              {gamingDetection.memoryUsagePercent.toFixed(0)}%
            </div>
          </div>
        </div>

        {gamingDetection.suggestedResumeAt && workerStatus !== 'gaming' && (
          <div className="border-t border-purple-500/30 pt-3 mt-3">
            <div className="text-xs text-gray-400 mb-2">
              Resume at{' '}
              <span className="text-yellow-400 font-medium">
                {new Date(gamingDetection.suggestedResumeAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>{' '}
              when demand peaks for 4x higher rates?
            </div>
            {gamingDetection.potentialEarningsCents && (
              <div className="text-xs text-emerald-400 mb-2">
                Potential: {formatRate(gamingDetection.potentialEarningsCents)}
              </div>
            )}
            <button
              onClick={handleScheduleResume}
              className="w-full px-3 py-1.5 text-xs font-medium bg-purple-500/20 text-purple-300 rounded hover:bg-purple-500/30 transition-colors"
              data-testid="schedule-resume-btn"
            >
              Schedule Smart Resume
            </button>
          </div>
        )}
      </div>
    );
  }

  return null;
}

function NextPeakWindow() {
  const { earningWindows, fetchEarningWindows } = useOpportunityStore();

  useEffect(() => {
    fetchEarningWindows();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Find next recommended window
  const now = new Date();
  const currentHour = now.getHours();
  const currentDay = now.getDay();

  const nextPeak = earningWindows.find(
    (w) =>
      w.isRecommended &&
      (w.dayOfWeek > currentDay || (w.dayOfWeek === currentDay && w.hour > currentHour))
  );

  if (!nextPeak) return null;

  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const isToday = nextPeak.dayOfWeek === currentDay;
  const isTomorrow = nextPeak.dayOfWeek === (currentDay + 1) % 7;

  const dayLabel = isToday ? 'Today' : isTomorrow ? 'Tomorrow' : dayNames[nextPeak.dayOfWeek];

  return (
    <div
      className="bg-gradient-to-r from-yellow-900/20 to-orange-900/20 rounded-lg p-3 border border-yellow-500/30"
      data-testid="next-peak-window"
    >
      <div className="flex items-center gap-2 mb-2">
        <svg
          className="w-4 h-4 text-yellow-400"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
          />
        </svg>
        <span className="text-xs font-medium text-yellow-300">Next Peak Window</span>
      </div>
      <div className="flex items-center justify-between">
        <div>
          <div className="text-fluid-sm text-white font-medium">
            {dayLabel} at {nextPeak.hour}:00
          </div>
          <div className="text-[10px] text-gray-500">
            {nextPeak.demandLevel.toUpperCase()} demand expected
          </div>
        </div>
        <div className="text-right">
          <div className="text-lg font-bold text-yellow-400">{nextPeak.rateMultiplier}x</div>
          <div className="text-[10px] text-gray-500">rate boost</div>
        </div>
      </div>
    </div>
  );
}

function SchedulerSettings() {
  const { schedulerConfig, updateSchedulerConfig } = useOpportunityStore();
  const [localConfig, setLocalConfig] = useState<SmartSchedulerConfig>(schedulerConfig);
  const [isDirty, setIsDirty] = useState(false);

  useEffect(() => {
    setLocalConfig(schedulerConfig);
  }, [schedulerConfig]);

  const handleChange = useCallback(
    (key: keyof SmartSchedulerConfig, value: boolean | number | number[] | null) => {
      setLocalConfig((prev) => ({ ...prev, [key]: value }));
      setIsDirty(true);
    },
    []
  );

  const handleSave = useCallback(async () => {
    await updateSchedulerConfig(localConfig);
    setIsDirty(false);
  }, [localConfig, updateSchedulerConfig]);

  return (
    <div className="space-y-density-sm" data-testid="scheduler-settings">
      <ToggleSwitch
        enabled={localConfig.isEnabled}
        onChange={(v) => handleChange('isEnabled', v)}
        label="Enable Smart Scheduling"
        description="Automatically optimize work timing for maximum earnings"
        testId="toggle-smart-scheduling"
      />

      {localConfig.isEnabled && (
        <>
          <ToggleSwitch
            enabled={localConfig.autoPauseGaming}
            onChange={(v) => handleChange('autoPauseGaming', v)}
            label="Auto-Pause for Gaming"
            description="Pause work when gaming is detected"
            testId="toggle-auto-pause-gaming"
          />

          <ToggleSwitch
            enabled={localConfig.autoResumeAfterGaming}
            onChange={(v) => handleChange('autoResumeAfterGaming', v)}
            label="Auto-Resume After Gaming"
            description="Resume work when gaming ends"
            testId="toggle-auto-resume"
          />

          <ToggleSwitch
            enabled={localConfig.showResumePrompts}
            onChange={(v) => handleChange('showResumePrompts', v)}
            label="Show Resume Prompts"
            description="Suggest optimal resume times"
            testId="toggle-resume-prompts"
          />

          {/* Minimum Rate Multiplier */}
          <div className="py-2">
            <div className="flex items-center justify-between mb-1">
              <div className="text-fluid-sm text-white">Minimum Rate Multiplier</div>
              <div className="text-fluid-sm font-medium text-comqute-cyan">
                {localConfig.minRateMultiplier.toFixed(1)}x
              </div>
            </div>
            <input
              type="range"
              min="1"
              max="2"
              step="0.1"
              value={localConfig.minRateMultiplier}
              onChange={(e) => handleChange('minRateMultiplier', parseFloat(e.target.value))}
              className="w-full h-1 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-comqute-cyan"
              data-testid="min-rate-slider"
            />
            <div className="flex justify-between text-[10px] text-gray-500 mt-1">
              <span>1.0x (any rate)</span>
              <span>2.0x (peak only)</span>
            </div>
          </div>
        </>
      )}

      {isDirty && (
        <button
          onClick={handleSave}
          className="w-full px-3 py-2 text-fluid-sm font-medium bg-comqute-cyan/20 text-comqute-cyan rounded-lg hover:bg-comqute-cyan/30 transition-colors"
          data-testid="save-scheduler-settings-btn"
        >
          Save Settings
        </button>
      )}
    </div>
  );
}

interface SmartSchedulerProps {
  prominence?: CardProminence;
}

export function SmartScheduler({ prominence }: SmartSchedulerProps) {
  const { schedulerConfig, gamingDetection } = useOpportunityStore();
  const [showSettings, setShowSettings] = useState(false);

  return (
    <Card
      className="h-full flex flex-col"
      prominence={prominence}
      data-testid="smart-scheduler"
      role="region"
      aria-label="Smart scheduling settings"
      aria-roledescription="smart-scheduler"
    >
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <svg
              className="w-5 h-5 text-emerald-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
            <span>Smart Scheduler</span>
            {schedulerConfig.isEnabled && (
              <span className="px-1.5 py-0.5 text-[10px] font-medium bg-emerald-900/30 text-emerald-400 rounded">
                ON
              </span>
            )}
          </div>
          <button
            onClick={() => setShowSettings(!showSettings)}
            className="p-1 rounded hover:bg-comqute-surface transition-colors"
            title="Settings"
            data-testid="scheduler-settings-toggle"
          >
            <svg
              className={`w-4 h-4 transition-transform ${showSettings ? 'rotate-90' : ''}`}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
              />
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
              />
            </svg>
          </button>
        </CardTitle>
      </CardHeader>

      <CardContent className="flex-1 overflow-y-auto space-y-density-sm">
        {showSettings ? (
          <SchedulerSettings />
        ) : (
          <>
            {/* Gaming Detection Card */}
            <GamingDetectionCard />

            {/* Next Peak Window */}
            <NextPeakWindow />

            {/* Quick Info */}
            {!gamingDetection?.isGaming && (
              <div className="bg-comqute-surface/50 rounded-lg p-3">
                <div className="flex items-center gap-2 mb-2">
                  <svg
                    className="w-4 h-4 text-comqute-cyan"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                    />
                  </svg>
                  <span className="text-xs font-medium text-gray-300">How It Works</span>
                </div>
                <ul className="text-[10px] text-gray-500 space-y-1">
                  <li className="flex items-start gap-1">
                    <span className="text-comqute-cyan">-</span>
                    Detects gaming and pauses work automatically
                  </li>
                  <li className="flex items-start gap-1">
                    <span className="text-comqute-cyan">-</span>
                    Suggests optimal resume times for peak earnings
                  </li>
                  <li className="flex items-start gap-1">
                    <span className="text-comqute-cyan">-</span>
                    Only works during high-demand periods if configured
                  </li>
                </ul>
              </div>
            )}

            {/* Status Message */}
            {schedulerConfig.isEnabled && (
              <div className="text-center py-2">
                <div className="text-xs text-gray-500">
                  Min rate threshold:{' '}
                  <span className="text-comqute-cyan font-medium">
                    {schedulerConfig.minRateMultiplier.toFixed(1)}x
                  </span>
                </div>
              </div>
            )}

            {!schedulerConfig.isEnabled && (
              <div className="text-center py-4">
                <div className="text-fluid-sm text-gray-500 mb-2">Smart Scheduling is disabled</div>
                <button
                  onClick={() => setShowSettings(true)}
                  className="px-4 py-2 text-xs font-medium bg-comqute-surface text-gray-300 rounded-lg hover:bg-comqute-card transition-colors"
                  data-testid="enable-scheduler-btn"
                >
                  Configure
                </button>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
