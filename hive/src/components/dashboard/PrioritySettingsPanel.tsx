import type { ReactNode } from 'react';
import { useEffect, useState, useCallback } from 'react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  type CardProminence,
} from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { useJobQueueStore, getWorkModeLabel, getWorkModeDescription, formatRate } from '@/stores';
import type { WorkModeType, ModelPreference, PricingFloor } from '@/types/job-queue';

function WorkModeOption({
  mode,
  currentMode,
  onSelect,
  isUpdating,
}: {
  mode: WorkModeType;
  currentMode: WorkModeType;
  onSelect: (mode: WorkModeType) => void;
  isUpdating: boolean;
}) {
  const isSelected = mode === currentMode;

  const icons: Record<WorkModeType, ReactNode> = {
    turbo: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M13 10V3L4 14h7v7l9-11h-7z"
        />
      </svg>
    ),
    selective: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
        />
      </svg>
    ),
    balanced: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M3 6l3 1m0 0l-3 9a5.002 5.002 0 006.001 0M6 7l3 9M6 7l6-2m6 2l3-1m-3 1l-3 9a5.002 5.002 0 006.001 0M18 7l3 9m-3-9l-6-2m0-2v2m0 16V5m0 16H9m3 0h3"
        />
      </svg>
    ),
  };

  const colors: Record<WorkModeType, string> = {
    turbo: isSelected
      ? 'border-yellow-500/50 bg-yellow-900/20'
      : 'border-gray-700 hover:border-yellow-500/30',
    selective: isSelected
      ? 'border-purple-500/50 bg-purple-900/20'
      : 'border-gray-700 hover:border-purple-500/30',
    balanced: isSelected
      ? 'border-cyan-500/50 bg-cyan-900/20'
      : 'border-gray-700 hover:border-cyan-500/30',
  };

  const iconColors: Record<WorkModeType, string> = {
    turbo: isSelected ? 'text-yellow-400' : 'text-gray-500',
    selective: isSelected ? 'text-purple-400' : 'text-gray-500',
    balanced: isSelected ? 'text-cyan-400' : 'text-gray-500',
  };

  return (
    <button
      onClick={() => onSelect(mode)}
      disabled={isUpdating || isSelected}
      className={`flex-1 p-3 rounded-lg border transition-all ${colors[mode]} ${
        isUpdating ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
      }`}
      data-testid={`work-mode-${mode}-btn`}
    >
      <div className={`flex justify-center mb-1 ${iconColors[mode]}`}>{icons[mode]}</div>
      <div className="text-xs font-medium text-white text-center">{getWorkModeLabel(mode)}</div>
    </button>
  );
}

function PricingFloorSlider({
  value,
  onChange,
  disabled,
}: {
  value: number;
  onChange: (value: number) => void;
  disabled: boolean;
}) {
  return (
    <div className="space-y-density-xs" data-testid="pricing-floor-slider">
      <div className="flex justify-between items-center">
        <span className="text-fluid-sm text-gray-400">Minimum Reward</span>
        <span className="text-fluid-sm font-medium text-hive-yellow">{formatRate(value)}</span>
      </div>
      <input
        type="range"
        min={0}
        max={20}
        step={1}
        value={value}
        onChange={(e) => onChange(parseInt(e.target.value, 10))}
        disabled={disabled}
        className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-hive-yellow disabled:opacity-50"
        data-testid="min-reward-slider"
      />
      <div className="flex justify-between text-xs text-gray-500">
        <span>$0.00</span>
        <span>$0.20</span>
      </div>
    </div>
  );
}

function ModelPreferenceItem({
  preference,
  onToggle,
  onWeightChange,
  disabled,
}: {
  preference: ModelPreference;
  onToggle: (modelId: string, enabled: boolean) => void;
  onWeightChange: (modelId: string, weight: number) => void;
  disabled: boolean;
}) {
  return (
    <div
      className={`flex items-center justify-between py-2 px-3 rounded-lg ${
        preference.enabled ? 'bg-gray-800/50' : 'bg-gray-900/30 opacity-60'
      }`}
      data-testid={`model-preference-${preference.modelId}`}
    >
      <div className="flex items-center gap-density-sm">
        <button
          onClick={() => onToggle(preference.modelId, !preference.enabled)}
          disabled={disabled}
          className={`w-5 h-5 rounded flex items-center justify-center border transition-colors ${
            preference.enabled
              ? 'bg-green-600 border-green-500'
              : 'bg-gray-700 border-gray-600 hover:border-gray-500'
          }`}
          data-testid={`toggle-model-${preference.modelId}`}
        >
          {preference.enabled && (
            <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 20 20">
              <path
                fillRule="evenodd"
                d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                clipRule="evenodd"
              />
            </svg>
          )}
        </button>
        <span className="text-fluid-sm text-white">{preference.modelName}</span>
      </div>
      <div className="flex items-center gap-density-xs">
        <span className="text-xs text-gray-500">Priority:</span>
        <select
          value={preference.priorityWeight}
          onChange={(e) => onWeightChange(preference.modelId, parseInt(e.target.value, 10))}
          disabled={disabled || !preference.enabled}
          className="bg-gray-700 border border-gray-600 rounded px-2 py-1 text-xs text-white disabled:opacity-50"
          data-testid={`priority-weight-${preference.modelId}`}
        >
          <option value={1}>Low</option>
          <option value={2}>Normal</option>
          <option value={3}>High</option>
        </select>
      </div>
    </div>
  );
}

function RejectBelowFloorToggle({
  enabled,
  onChange,
  disabled,
}: {
  enabled: boolean;
  onChange: (enabled: boolean) => void;
  disabled: boolean;
}) {
  return (
    <div className="flex items-center justify-between py-2" data-testid="reject-below-floor-toggle">
      <div>
        <div className="text-fluid-sm text-white">Auto-reject low-paying jobs</div>
        <div className="text-xs text-gray-500">Automatically decline jobs below your minimum</div>
      </div>
      <button
        onClick={() => onChange(!enabled)}
        disabled={disabled}
        className={`relative w-11 h-6 rounded-full transition-colors ${
          enabled ? 'bg-green-600' : 'bg-gray-600'
        } disabled:opacity-50`}
        data-testid="reject-toggle-btn"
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

interface PrioritySettingsPanelProps {
  prominence?: CardProminence;
}

export function PrioritySettingsPanel({ prominence }: PrioritySettingsPanelProps) {
  const {
    prioritySettings,
    isLoadingSettings,
    fetchPrioritySettings,
    setWorkMode,
    updatePricingFloor,
    updateModelPreference,
  } = useJobQueueStore();

  const [isUpdating, setIsUpdating] = useState(false);
  const [localPricingFloor, setLocalPricingFloor] = useState<PricingFloor | null>(null);

  useEffect(() => {
    fetchPrioritySettings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (prioritySettings?.pricingFloor) {
      setLocalPricingFloor(prioritySettings.pricingFloor);
    }
  }, [prioritySettings?.pricingFloor]);

  const handleWorkModeChange = useCallback(
    async (mode: WorkModeType) => {
      setIsUpdating(true);
      try {
        await setWorkMode(mode);
      } finally {
        setIsUpdating(false);
      }
    },
    [setWorkMode]
  );

  const handlePricingFloorChange = useCallback(
    async (value: number) => {
      if (!localPricingFloor) return;

      const newFloor = { ...localPricingFloor, minCreditReward: value };
      setLocalPricingFloor(newFloor);

      // Debounce the actual update
      setIsUpdating(true);
      try {
        await updatePricingFloor(newFloor);
      } finally {
        setIsUpdating(false);
      }
    },
    [localPricingFloor, updatePricingFloor]
  );

  const handleRejectToggle = useCallback(
    async (enabled: boolean) => {
      if (!localPricingFloor) return;

      const newFloor = { ...localPricingFloor, rejectBelowFloor: enabled };
      setLocalPricingFloor(newFloor);

      setIsUpdating(true);
      try {
        await updatePricingFloor(newFloor);
      } finally {
        setIsUpdating(false);
      }
    },
    [localPricingFloor, updatePricingFloor]
  );

  const handleModelToggle = useCallback(
    async (modelId: string, enabled: boolean) => {
      const pref = prioritySettings?.modelPreferences.find((p) => p.modelId === modelId);
      if (!pref) return;

      setIsUpdating(true);
      try {
        await updateModelPreference(modelId, enabled, pref.priorityWeight, pref.minReward);
      } finally {
        setIsUpdating(false);
      }
    },
    [prioritySettings, updateModelPreference]
  );

  const handleWeightChange = useCallback(
    async (modelId: string, weight: number) => {
      const pref = prioritySettings?.modelPreferences.find((p) => p.modelId === modelId);
      if (!pref) return;

      setIsUpdating(true);
      try {
        await updateModelPreference(modelId, pref.enabled, weight, pref.minReward);
      } finally {
        setIsUpdating(false);
      }
    },
    [prioritySettings, updateModelPreference]
  );

  const currentMode = prioritySettings?.workMode.mode || 'balanced';

  return (
    <Card
      className="h-full flex flex-col"
      prominence={prominence}
      data-testid="priority-settings-panel"
      role="region"
      aria-label="Work priority settings"
      aria-roledescription="priority-settings"
    >
      <CardHeader>
        <CardTitle className="flex items-center gap-density-xs">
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
              d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4"
            />
          </svg>
          <span>Priority Settings</span>
          {isLoadingSettings && <Spinner size="sm" />}
        </CardTitle>
      </CardHeader>

      <CardContent className="flex-1 overflow-auto space-y-density-md">
        {/* Work Mode Selection */}
        <div>
          <span className="text-gray-400 text-xs uppercase tracking-wide block mb-2">
            Work Mode
          </span>
          <div className="flex gap-density-xs">
            <WorkModeOption
              mode="turbo"
              currentMode={currentMode}
              onSelect={handleWorkModeChange}
              isUpdating={isUpdating}
            />
            <WorkModeOption
              mode="balanced"
              currentMode={currentMode}
              onSelect={handleWorkModeChange}
              isUpdating={isUpdating}
            />
            <WorkModeOption
              mode="selective"
              currentMode={currentMode}
              onSelect={handleWorkModeChange}
              isUpdating={isUpdating}
            />
          </div>
          <div className="mt-2 text-xs text-gray-500 text-center">
            {getWorkModeDescription(currentMode)}
          </div>
        </div>

        {/* Pricing Floor */}
        <div className="pt-2 border-t border-hive-border">
          <span className="text-gray-400 text-xs uppercase tracking-wide block mb-3">
            Pricing Floor
          </span>
          {localPricingFloor && (
            <>
              <PricingFloorSlider
                value={localPricingFloor.minCreditReward}
                onChange={handlePricingFloorChange}
                disabled={isUpdating}
              />
              <div className="mt-3">
                <RejectBelowFloorToggle
                  enabled={localPricingFloor.rejectBelowFloor}
                  onChange={handleRejectToggle}
                  disabled={isUpdating}
                />
              </div>
            </>
          )}
        </div>

        {/* Model Preferences */}
        <div className="pt-2 border-t border-hive-border">
          <span className="text-gray-400 text-xs uppercase tracking-wide block mb-2">
            Model Preferences
          </span>
          <div className="space-y-density-xs">
            {prioritySettings?.modelPreferences.map((pref) => (
              <ModelPreferenceItem
                key={pref.modelId}
                preference={pref}
                onToggle={handleModelToggle}
                onWeightChange={handleWeightChange}
                disabled={isUpdating}
              />
            ))}
          </div>
        </div>

        {/* Mode-specific Settings Info */}
        {currentMode === 'turbo' && (
          <div className="p-3 rounded-lg bg-yellow-900/20 border border-yellow-500/30">
            <div className="flex items-start gap-density-xs">
              <svg
                className="w-4 h-4 text-yellow-400 mt-0.5 flex-shrink-0"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M13 10V3L4 14h7v7l9-11h-7z"
                />
              </svg>
              <div className="text-xs text-yellow-200">
                <strong>Turbo Mode Active</strong>
                <p className="text-yellow-300/70 mt-0.5">
                  GPU will accept jobs at reduced rates during idle periods to maximize utilization.
                </p>
              </div>
            </div>
          </div>
        )}

        {currentMode === 'selective' && (
          <div className="p-3 rounded-lg bg-purple-900/20 border border-purple-500/30">
            <div className="flex items-start gap-density-xs">
              <svg
                className="w-4 h-4 text-purple-400 mt-0.5 flex-shrink-0"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
                />
              </svg>
              <div className="text-xs text-purple-200">
                <strong>Selective Mode Active</strong>
                <p className="text-purple-300/70 mt-0.5">
                  Only premium and high-value jobs will be accepted. May result in longer idle
                  periods.
                </p>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
