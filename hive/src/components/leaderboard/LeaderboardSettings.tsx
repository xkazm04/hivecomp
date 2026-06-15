/**
 * LeaderboardSettings - User privacy and display settings for leaderboards
 *
 * Allows users to configure:
 * - Anonymous mode (opt-in)
 * - Show/hide on public leaderboard
 * - Display name customization
 * - Country and GPU visibility
 */
import { useState } from 'react';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { useLeaderboardStore, useLeaderboardSettings } from '@/stores';
import type { PrivacyMode } from '@/types/leaderboard';

interface LeaderboardSettingsProps {
  className?: string;
  onClose?: () => void;
}

export function LeaderboardSettings({ className, onClose }: LeaderboardSettingsProps) {
  const settings = useLeaderboardSettings();
  const { updateSettings } = useLeaderboardStore();
  const [isSaving, setIsSaving] = useState(false);
  const [localSettings, setLocalSettings] = useState(settings);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await updateSettings(localSettings);
      onClose?.();
    } catch (error) {
      console.error('Failed to save settings:', error);
    } finally {
      setIsSaving(false);
    }
  };

  const hasChanges = JSON.stringify(settings) !== JSON.stringify(localSettings);

  return (
    <Card
      className={cn('w-full max-w-md max-h-[90vh] overflow-y-auto', className)}
      data-testid="leaderboard-settings"
    >
      <CardHeader className="pb-4">
        <CardTitle className="flex items-center gap-2">
          <SettingsIcon className="w-5 h-5 text-comqute-cyan" />
          <span>Leaderboard Settings</span>
        </CardTitle>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* Privacy Mode */}
        <div>
          <label className="block text-sm font-medium text-gray-300 mb-2">Privacy Mode</label>
          <div className="flex gap-3">
            <PrivacyOption
              mode="public"
              label="Public"
              description="Show your username on leaderboards"
              selected={localSettings.privacyMode === 'public'}
              onSelect={() => setLocalSettings({ ...localSettings, privacyMode: 'public' })}
            />
            <PrivacyOption
              mode="anonymous"
              label="Anonymous"
              description="Hide your identity with a random ID"
              selected={localSettings.privacyMode === 'anonymous'}
              onSelect={() => setLocalSettings({ ...localSettings, privacyMode: 'anonymous' })}
            />
          </div>
        </div>

        {/* Show on Leaderboard */}
        <div>
          <label className="flex items-center justify-between">
            <div>
              <span className="block text-sm font-medium text-gray-300">
                Appear on Public Leaderboard
              </span>
              <span className="text-xs text-gray-500">
                Opt out to hide from all public rankings
              </span>
            </div>
            <ToggleSwitch
              checked={localSettings.showOnLeaderboard}
              onChange={(checked) =>
                setLocalSettings({ ...localSettings, showOnLeaderboard: checked })
              }
              testId="settings-show-leaderboard-toggle"
            />
          </label>
        </div>

        {/* Display Name */}
        <div>
          <label className="block text-sm font-medium text-gray-300 mb-2">
            Leaderboard Display Name
          </label>
          <input
            type="text"
            value={localSettings.displayName || ''}
            onChange={(e) =>
              setLocalSettings({
                ...localSettings,
                displayName: e.target.value || null,
              })
            }
            placeholder="Enter a custom display name..."
            className={cn(
              'w-full px-3 py-2 rounded-lg',
              'bg-comqute-surface border border-comqute-border',
              'text-white placeholder-gray-500',
              'focus:outline-none focus:ring-2 focus:ring-comqute-cyan/50'
            )}
            maxLength={32}
            disabled={localSettings.privacyMode === 'anonymous'}
            data-testid="settings-display-name-input"
          />
          <span className="text-xs text-gray-500 mt-1 block">
            {localSettings.privacyMode === 'anonymous'
              ? 'Display name hidden in anonymous mode'
              : 'Leave empty to use your account name'}
          </span>
        </div>

        {/* Additional Visibility Options */}
        <div className="space-y-3">
          <label className="block text-sm font-medium text-gray-300">Show on Profile</label>

          <label className="flex items-center justify-between py-2">
            <span className="text-sm text-gray-400">Show Country Flag</span>
            <ToggleSwitch
              checked={localSettings.showCountry}
              onChange={(checked) => setLocalSettings({ ...localSettings, showCountry: checked })}
              testId="settings-show-country-toggle"
            />
          </label>

          <label className="flex items-center justify-between py-2">
            <span className="text-sm text-gray-400">Show GPU Model</span>
            <ToggleSwitch
              checked={localSettings.showGpuModel}
              onChange={(checked) => setLocalSettings({ ...localSettings, showGpuModel: checked })}
              testId="settings-show-gpu-toggle"
            />
          </label>
        </div>

        {/* Anonymous Mode Info */}
        {localSettings.privacyMode === 'anonymous' && (
          <div className="p-3 rounded-lg bg-comqute-fuchsia/10 border border-comqute-fuchsia/30">
            <div className="flex items-start gap-2">
              <ShieldIcon className="w-5 h-5 text-comqute-fuchsia flex-shrink-0 mt-0.5" />
              <div className="text-xs">
                <div className="font-medium text-comqute-fuchsia mb-1">Anonymous Mode Enabled</div>
                <div className="text-gray-400">
                  Your contributions will appear with a random identifier like "Anon_8x7f2". Your
                  real username won't be visible on any leaderboards.
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex gap-3 pt-4 border-t border-comqute-border">
          {onClose && (
            <Button
              variant="secondary"
              onClick={onClose}
              className="flex-1"
              disabled={isSaving}
              data-testid="settings-cancel-btn"
            >
              Cancel
            </Button>
          )}
          <Button
            variant="primary"
            onClick={handleSave}
            className="flex-1"
            disabled={!hasChanges || isSaving}
            data-testid="settings-save-btn"
          >
            {isSaving ? 'Saving...' : 'Save Settings'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

// ============================================================================
// Helper Components
// ============================================================================

interface PrivacyOptionProps {
  mode: PrivacyMode;
  label: string;
  description: string;
  selected: boolean;
  onSelect: () => void;
}

function PrivacyOption({ mode, label, description, selected, onSelect }: PrivacyOptionProps) {
  return (
    <button
      onClick={onSelect}
      className={cn(
        'flex-1 p-3 rounded-lg border transition-all text-left',
        selected
          ? 'bg-comqute-cyan/10 border-comqute-cyan/50'
          : 'bg-comqute-surface/50 border-comqute-border hover:border-comqute-border/80'
      )}
      data-testid={`settings-privacy-${mode}`}
    >
      <div className="flex items-center gap-2 mb-1">
        {mode === 'public' ? (
          <UserIcon className={cn('w-4 h-4', selected ? 'text-comqute-cyan' : 'text-gray-400')} />
        ) : (
          <MaskIcon className={cn('w-4 h-4', selected ? 'text-comqute-cyan' : 'text-gray-400')} />
        )}
        <span
          className={cn('text-sm font-medium', selected ? 'text-comqute-cyan' : 'text-gray-300')}
        >
          {label}
        </span>
      </div>
      <span className="text-xs text-gray-500">{description}</span>
    </button>
  );
}

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  testId?: string;
}

function ToggleSwitch({ checked, onChange, testId }: ToggleSwitchProps) {
  return (
    <button
      onClick={() => onChange(!checked)}
      className={cn(
        'relative w-11 h-6 rounded-full transition-colors',
        checked ? 'bg-comqute-cyan' : 'bg-gray-600'
      )}
      role="switch"
      aria-checked={checked}
      data-testid={testId}
    >
      <span
        className={cn(
          'absolute top-1 left-1 w-4 h-4 bg-white rounded-full transition-transform',
          checked && 'translate-x-5'
        )}
      />
    </button>
  );
}

// ============================================================================
// Icons
// ============================================================================

function SettingsIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

function UserIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  );
}

function MaskIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
      <circle cx="12" cy="12" r="10" />
      <path d="M12 17h.01" />
    </svg>
  );
}

function ShieldIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  );
}
