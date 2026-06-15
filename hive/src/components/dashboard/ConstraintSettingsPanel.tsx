import { useEffect, useState, useCallback, useMemo } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { InfoTooltip } from '@/components/ui/InfoTooltip';
import { Spinner } from '@/components/ui/Spinner';
import { useGpuStore, useConstraintStore } from '@/stores';
import {
  getSmartDefaults,
  getGpuModelName,
  compareWithDefaults,
  type SmartDefaults,
} from '@/lib/gpu-smart-defaults';

interface SettingSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit: string;
  onChange: (value: number) => void;
  disabled?: boolean;
  explanation: string;
  recommended?: number;
  warningThreshold?: number;
  dangerThreshold?: number;
  testId: string;
}

function SettingSlider({
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  onChange,
  disabled,
  explanation,
  recommended,
  warningThreshold,
  dangerThreshold,
  testId,
}: SettingSliderProps) {
  const isAtRecommended = recommended !== undefined && value === recommended;
  const isWarning = warningThreshold !== undefined && value > warningThreshold;
  const isDanger = dangerThreshold !== undefined && value > dangerThreshold;

  const valueColor = isDanger
    ? 'text-red-400'
    : isWarning
      ? 'text-yellow-400'
      : isAtRecommended
        ? 'text-green-400'
        : 'text-hive-yellow';

  return (
    <div className="space-y-2" data-testid={testId}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-fluid-sm text-gray-300">{label}</span>
          <InfoTooltip content={explanation} placement="right" data-testid={`${testId}-tooltip`} />
        </div>
        <div className="flex items-center gap-2">
          <span className={`text-fluid-sm font-medium ${valueColor}`}>
            {value}
            {unit}
          </span>
          {isAtRecommended && (
            <span
              className="text-fluid-xs text-green-400/70 flex items-center gap-1"
              data-testid={`${testId}-recommended-badge`}
            >
              <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                <path
                  fillRule="evenodd"
                  d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                  clipRule="evenodd"
                />
              </svg>
              Recommended
            </span>
          )}
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseInt(e.target.value, 10))}
        disabled={disabled}
        className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-hive-yellow disabled:opacity-50"
        data-testid={`${testId}-slider`}
      />
      <div className="flex justify-between text-fluid-xs text-gray-500">
        <span>
          {min}
          {unit}
        </span>
        {recommended !== undefined && (
          <span className="text-green-400/50">
            Rec: {recommended}
            {unit}
          </span>
        )}
        <span>
          {max}
          {unit}
        </span>
      </div>
    </div>
  );
}

interface ToggleSettingProps {
  label: string;
  description: string;
  enabled: boolean;
  onChange: (enabled: boolean) => void;
  disabled?: boolean;
  explanation: string;
  testId: string;
}

function ToggleSetting({
  label,
  description,
  enabled,
  onChange,
  disabled,
  explanation,
  testId,
}: ToggleSettingProps) {
  return (
    <div className="flex items-center justify-between py-2" data-testid={testId}>
      <div className="flex-1">
        <div className="flex items-center gap-1.5">
          <span className="text-fluid-sm text-white">{label}</span>
          <InfoTooltip content={explanation} placement="right" data-testid={`${testId}-tooltip`} />
        </div>
        <div className="text-fluid-xs text-gray-500">{description}</div>
      </div>
      <button
        onClick={() => onChange(!enabled)}
        disabled={disabled}
        className={`relative w-11 h-6 rounded-full transition-colors ${
          enabled ? 'bg-green-600' : 'bg-gray-600'
        } disabled:opacity-50`}
        data-testid={`${testId}-toggle`}
      >
        <div
          className={`absolute top-0.5 w-5 h-5 bg-white rounded-full transition-transform ${
            enabled ? 'translate-x-5' : 'translate-x-0.5'
          }`}
        />
      </button>
    </div>
  );
}

export function ConstraintSettingsPanel() {
  const { selectedDevice } = useGpuStore();
  const {
    enforcementConfig,
    limitOverrides,
    isLoading,
    fetchEnforcementConfig,
    updateEnforcementConfig,
    loadLimitOverrides,
    updateLimitOverrides,
  } = useConstraintStore();

  const [isUpdating, setIsUpdating] = useState(false);
  const [localSettings, setLocalSettings] = useState<{
    temperatureLimit: number;
    maxVramPercent: number;
    maxGpuPercent: number;
    bandwidthCapMbps: number | null;
    gracePeriodSeconds: number;
    abortOnViolation: boolean;
  } | null>(null);

  // Calculate smart defaults based on detected GPU
  const smartDefaults = useMemo<SmartDefaults>(
    () => getSmartDefaults(selectedDevice),
    [selectedDevice]
  );

  const gpuModelName = useMemo(
    () => (selectedDevice ? getGpuModelName(selectedDevice) : 'your GPU'),
    [selectedDevice]
  );

  // Initialize local settings from enforcement config + persisted overrides
  useEffect(() => {
    fetchEnforcementConfig();
    loadLimitOverrides();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (enforcementConfig && !localSettings) {
      // Prefer the user's persisted hardware-limit overrides; fall back to the
      // GPU-aware smart defaults when no override has been saved yet.
      setLocalSettings({
        temperatureLimit: limitOverrides?.temperatureLimit ?? smartDefaults.temperature.limit,
        maxVramPercent: limitOverrides?.maxVramPercent ?? smartDefaults.vram.maxPercent,
        maxGpuPercent: limitOverrides?.maxGpuPercent ?? smartDefaults.gpuUtilization.maxPercent,
        bandwidthCapMbps: limitOverrides?.bandwidthCapMbps ?? smartDefaults.bandwidth.capMbps,
        gracePeriodSeconds: enforcementConfig.gracePeriodSeconds,
        abortOnViolation: enforcementConfig.abortCurrentJobOnViolation,
      });
    }
  }, [enforcementConfig, limitOverrides, localSettings, smartDefaults]);

  // Check if settings match recommended defaults
  const settingsComparison = useMemo(() => {
    if (!localSettings) return null;
    return compareWithDefaults(localSettings, smartDefaults);
  }, [localSettings, smartDefaults]);

  const hasNonRecommendedSettings = useMemo(() => {
    if (!settingsComparison) return false;
    return (
      !settingsComparison.temperatureLimit.isRecommended ||
      !settingsComparison.maxVramPercent.isRecommended ||
      !settingsComparison.maxGpuPercent.isRecommended ||
      !settingsComparison.gracePeriod.isRecommended
    );
  }, [settingsComparison]);

  const handleSettingChange = useCallback(
    async <K extends keyof NonNullable<typeof localSettings>>(
      key: K,
      value: NonNullable<typeof localSettings>[K]
    ) => {
      if (!localSettings || !enforcementConfig) return;

      const newSettings = { ...localSettings, [key]: value };
      setLocalSettings(newSettings);

      // Update enforcement config on backend
      setIsUpdating(true);
      try {
        await updateEnforcementConfig({
          ...enforcementConfig,
          gracePeriodSeconds: newSettings.gracePeriodSeconds,
          abortCurrentJobOnViolation: newSettings.abortOnViolation,
        });
        // Persist the hardware-limit overrides (temperature / VRAM% / GPU% /
        // bandwidth). These have no field on the backend enforcement config,
        // so they are stored via the constraint store's localStorage-backed
        // override action instead of being dropped on the floor.
        updateLimitOverrides({
          temperatureLimit: newSettings.temperatureLimit,
          maxVramPercent: newSettings.maxVramPercent,
          maxGpuPercent: newSettings.maxGpuPercent,
          bandwidthCapMbps: newSettings.bandwidthCapMbps,
        });
      } finally {
        setIsUpdating(false);
      }
    },
    [localSettings, enforcementConfig, updateEnforcementConfig, updateLimitOverrides]
  );

  const handleResetToRecommended = useCallback(async () => {
    if (!enforcementConfig) return;

    const recommendedSettings = {
      temperatureLimit: smartDefaults.temperature.limit,
      maxVramPercent: smartDefaults.vram.maxPercent,
      maxGpuPercent: smartDefaults.gpuUtilization.maxPercent,
      bandwidthCapMbps: smartDefaults.bandwidth.capMbps,
      gracePeriodSeconds: smartDefaults.gracePeriod.seconds,
      abortOnViolation: false,
    };

    setLocalSettings(recommendedSettings);

    setIsUpdating(true);
    try {
      await updateEnforcementConfig({
        ...enforcementConfig,
        gracePeriodSeconds: recommendedSettings.gracePeriodSeconds,
        abortCurrentJobOnViolation: recommendedSettings.abortOnViolation,
      });
      // Persist the recommended hardware limits alongside the enforcement config.
      updateLimitOverrides({
        temperatureLimit: recommendedSettings.temperatureLimit,
        maxVramPercent: recommendedSettings.maxVramPercent,
        maxGpuPercent: recommendedSettings.maxGpuPercent,
        bandwidthCapMbps: recommendedSettings.bandwidthCapMbps,
      });
    } finally {
      setIsUpdating(false);
    }
  }, [enforcementConfig, smartDefaults, updateEnforcementConfig, updateLimitOverrides]);

  if (isLoading || !localSettings) {
    return (
      <Card
        className="h-full flex flex-col"
        data-testid="constraint-settings-panel"
        role="region"
        aria-label="Resource constraint settings"
      >
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <svg
              className="w-5 h-5 text-orange-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
              />
            </svg>
            <span>Resource Limits</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex-1 flex items-center justify-center">
          <Spinner size="lg" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card
      className="h-full flex flex-col"
      data-testid="constraint-settings-panel"
      role="region"
      aria-label="Resource constraint settings"
    >
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <svg
              className="w-5 h-5 text-orange-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
              />
            </svg>
            <span>Resource Limits</span>
            {isUpdating && <Spinner size="sm" />}
          </div>
        </CardTitle>
      </CardHeader>

      <CardContent className="flex-1 overflow-auto space-y-4">
        {/* GPU Info Banner */}
        {selectedDevice && (
          <div
            className="p-3 rounded-lg bg-gray-800/50 border border-gray-700/50"
            data-testid="gpu-info-banner"
          >
            <div className="flex items-center gap-2 text-fluid-sm">
              <svg
                className="w-4 h-4 text-cyan-400"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 3v2m6-2v2M9 19v2m6-2v2M5 9H3m2 6H3m18-6h-2m2 6h-2M7 19h10a2 2 0 002-2V7a2 2 0 00-2-2H7a2 2 0 00-2 2v10a2 2 0 002 2zM9 9h6v6H9V9z"
                />
              </svg>
              <span className="text-gray-300">
                Optimized for <span className="font-medium text-white">{gpuModelName}</span>
              </span>
            </div>
          </div>
        )}

        {/* Temperature Limit */}
        <SettingSlider
          label="Temperature Limit"
          value={localSettings.temperatureLimit}
          min={50}
          max={smartDefaults.temperature.hardMax}
          unit="°C"
          onChange={(v) => handleSettingChange('temperatureLimit', v)}
          disabled={isUpdating}
          explanation={smartDefaults.temperature.explanation}
          recommended={smartDefaults.temperature.limit}
          warningThreshold={smartDefaults.temperature.limit + 5}
          dangerThreshold={smartDefaults.temperature.hardMax - 5}
          testId="temperature-limit-setting"
        />

        {/* VRAM Usage */}
        <div className="pt-2 border-t border-hive-border">
          <SettingSlider
            label="Max VRAM Usage"
            value={localSettings.maxVramPercent}
            min={50}
            max={100}
            unit="%"
            onChange={(v) => handleSettingChange('maxVramPercent', v)}
            disabled={isUpdating}
            explanation={smartDefaults.vram.explanation}
            recommended={smartDefaults.vram.maxPercent}
            warningThreshold={95}
            dangerThreshold={98}
            testId="vram-limit-setting"
          />
        </div>

        {/* GPU Utilization */}
        <div className="pt-2 border-t border-hive-border">
          <SettingSlider
            label="Max GPU Utilization"
            value={localSettings.maxGpuPercent}
            min={50}
            max={100}
            unit="%"
            onChange={(v) => handleSettingChange('maxGpuPercent', v)}
            disabled={isUpdating}
            explanation={smartDefaults.gpuUtilization.explanation}
            recommended={smartDefaults.gpuUtilization.maxPercent}
            testId="gpu-utilization-setting"
          />
        </div>

        {/* Grace Period */}
        <div className="pt-2 border-t border-hive-border">
          <SettingSlider
            label="Grace Period"
            value={localSettings.gracePeriodSeconds}
            min={5}
            max={120}
            step={5}
            unit="s"
            onChange={(v) => handleSettingChange('gracePeriodSeconds', v)}
            disabled={isUpdating}
            explanation={smartDefaults.gracePeriod.explanation}
            recommended={smartDefaults.gracePeriod.seconds}
            testId="grace-period-setting"
          />
        </div>

        {/* Abort Job on Violation */}
        <div className="pt-2 border-t border-hive-border">
          <ToggleSetting
            label="Abort job on violation"
            description="Stop current job immediately when limits are exceeded"
            enabled={localSettings.abortOnViolation}
            onChange={(v) => handleSettingChange('abortOnViolation', v)}
            disabled={isUpdating}
            explanation="When enabled, the current job will be aborted immediately if temperature or utilization limits are exceeded. When disabled, the job will finish before pausing. Disabled is recommended to avoid wasted work."
            testId="abort-on-violation-setting"
          />
        </div>

        {/* Reset to Recommended Button */}
        {hasNonRecommendedSettings && (
          <div className="pt-3">
            <Button
              variant="secondary"
              size="sm"
              onClick={handleResetToRecommended}
              disabled={isUpdating}
              className="w-full"
              data-testid="reset-to-recommended-btn"
            >
              <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                />
              </svg>
              Reset to Recommended
            </Button>
          </div>
        )}

        {/* All Recommended Badge */}
        {!hasNonRecommendedSettings && (
          <div
            className="p-3 rounded-lg bg-green-900/20 border border-green-500/30"
            data-testid="all-recommended-banner"
          >
            <div className="flex items-center gap-2">
              <svg
                className="w-4 h-4 text-green-400"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
              <span className="text-fluid-sm text-green-200">
                All settings are optimized for {gpuModelName}
              </span>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
