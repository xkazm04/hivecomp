import { useRef, useState, useCallback } from 'react';
import { useUISettingsStore } from '@/stores';
import { DEFAULT_ELECTRICITY_RATE_CENTS } from '@/types/config';
import type {
  DensityMode,
  ModuleCategory,
  NotifyPreferences,
  ElectricitySettings,
} from '@/types/config';
import { cn } from '@/lib/cn';
import { CheckCircleIcon, CloseIcon, TrashIcon } from '@/components/ui/icons';

/**
 * The subset of UISettings state that is persisted to localStorage
 * (mirrors the `partialize` config in ui-settings-store.ts).
 */
interface ExportablePreferences {
  density: DensityMode;
  showPanelConnections: boolean;
  isBeginnerMode: boolean;
  hasSeenBeginnerMode: boolean;
  activeModule: ModuleCategory;
  notifyWhenAvailable: NotifyPreferences;
  electricity: ElectricitySettings;
}

/** Default values for the persisted preferences (mirrors store initial state). */
const DEFAULT_PREFERENCES: ExportablePreferences = {
  density: 'comfortable',
  showPanelConnections: false,
  isBeginnerMode: true,
  hasSeenBeginnerMode: false,
  activeModule: 'service',
  notifyWhenAvailable: {
    general: false,
    network: false,
  },
  electricity: {
    rateCentsPerKwh: DEFAULT_ELECTRICITY_RATE_CENTS,
    isCustomRate: false,
  },
};

const EXPORT_VERSION = 1;
const EXPORT_KIND = 'comqute-preferences';

const VALID_DENSITY: DensityMode[] = ['compact', 'comfortable', 'spacious'];
const VALID_MODULE: ModuleCategory[] = ['service', 'market', 'pools', 'reputation', 'settings'];

type Feedback = { type: 'success' | 'error'; message: string } | null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * Validate and normalize an arbitrary parsed object into a partial set of
 * preferences. Unknown / malformed fields are dropped rather than throwing so
 * that a partially-valid file still imports the parts it can.
 */
function parsePreferences(raw: unknown): Partial<ExportablePreferences> {
  // Accept both the wrapped export shape ({ kind, version, preferences })
  // and a bare preferences object.
  const source: unknown =
    isRecord(raw) && isRecord(raw.preferences) ? raw.preferences : raw;

  if (!isRecord(source)) {
    throw new Error('File does not contain a valid preferences object.');
  }

  const result: Partial<ExportablePreferences> = {};

  if (typeof source.density === 'string' && VALID_DENSITY.includes(source.density as DensityMode)) {
    result.density = source.density as DensityMode;
  }
  if (typeof source.showPanelConnections === 'boolean') {
    result.showPanelConnections = source.showPanelConnections;
  }
  if (typeof source.isBeginnerMode === 'boolean') {
    result.isBeginnerMode = source.isBeginnerMode;
  }
  if (typeof source.hasSeenBeginnerMode === 'boolean') {
    result.hasSeenBeginnerMode = source.hasSeenBeginnerMode;
  }
  if (
    typeof source.activeModule === 'string' &&
    VALID_MODULE.includes(source.activeModule as ModuleCategory)
  ) {
    result.activeModule = source.activeModule as ModuleCategory;
  }
  if (isRecord(source.notifyWhenAvailable)) {
    const notify = source.notifyWhenAvailable;
    result.notifyWhenAvailable = {
      general:
        typeof notify.general === 'boolean'
          ? notify.general
          : DEFAULT_PREFERENCES.notifyWhenAvailable.general,
      network:
        typeof notify.network === 'boolean'
          ? notify.network
          : DEFAULT_PREFERENCES.notifyWhenAvailable.network,
    };
  }
  if (isRecord(source.electricity)) {
    const elec = source.electricity;
    const rate = elec.rateCentsPerKwh;
    if (typeof rate === 'number' && isFinite(rate) && rate >= 0) {
      result.electricity = {
        rateCentsPerKwh: rate,
        isCustomRate:
          typeof elec.isCustomRate === 'boolean' ? elec.isCustomRate : true,
      };
    }
  }

  if (Object.keys(result).length === 0) {
    throw new Error('No recognizable preferences were found in the file.');
  }

  return result;
}

/**
 * Apply a (validated, partial) set of preferences to the consolidated store.
 * Density is applied via `setDensity` so the document density class updates too.
 */
function applyPreferences(prefs: Partial<ExportablePreferences>): void {
  const store = useUISettingsStore.getState();
  const { density, ...rest } = prefs;

  if (Object.keys(rest).length > 0) {
    useUISettingsStore.setState(rest);
  }
  if (density) {
    // setDensity also re-applies the density CSS class to <html>.
    store.setDensity(density);
  }
}

export function PreferencesBackupSection() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const feedbackTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showFeedback = useCallback((next: Feedback) => {
    if (feedbackTimeoutRef.current) {
      clearTimeout(feedbackTimeoutRef.current);
    }
    setFeedback(next);
    if (next) {
      feedbackTimeoutRef.current = setTimeout(() => setFeedback(null), 5000);
    }
  }, []);

  const handleExport = useCallback(() => {
    try {
      const state = useUISettingsStore.getState();
      const preferences: ExportablePreferences = {
        density: state.density,
        showPanelConnections: state.showPanelConnections,
        isBeginnerMode: state.isBeginnerMode,
        hasSeenBeginnerMode: state.hasSeenBeginnerMode,
        activeModule: state.activeModule,
        notifyWhenAvailable: state.notifyWhenAvailable,
        electricity: state.electricity,
      };

      const payload = {
        kind: EXPORT_KIND,
        version: EXPORT_VERSION,
        exportedAt: new Date().toISOString(),
        preferences,
      };

      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `comqute-preferences-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      showFeedback({ type: 'success', message: 'Preferences exported.' });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error.';
      showFeedback({ type: 'error', message: `Export failed: ${message}` });
    }
  }, [showFeedback]);

  const handleImportClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleFileChange = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      // Reset the input so selecting the same file again still fires onChange.
      event.target.value = '';
      if (!file) return;

      try {
        const text = await file.text();
        let parsed: unknown;
        try {
          parsed = JSON.parse(text);
        } catch {
          throw new Error('The selected file is not valid JSON.');
        }

        const prefs = parsePreferences(parsed);
        applyPreferences(prefs);

        const count = Object.keys(prefs).length;
        showFeedback({
          type: 'success',
          message: `Imported ${count} preference${count === 1 ? '' : 's'}.`,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown error.';
        showFeedback({ type: 'error', message: `Import failed: ${message}` });
      }
    },
    [showFeedback]
  );

  const handleReset = useCallback(() => {
    try {
      applyPreferences(DEFAULT_PREFERENCES);
      showFeedback({ type: 'success', message: 'Preferences reset to defaults.' });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error.';
      showFeedback({ type: 'error', message: `Reset failed: ${message}` });
    }
  }, [showFeedback]);

  return (
    <div className="space-y-4 pt-density-lg border-t border-comqute-border">
      <div>
        <h3 className="text-fluid-lg font-medium text-white mb-density-xs">
          Backup &amp; Reset
        </h3>
        <p className="text-fluid-sm text-comqute-muted">
          Export your preferences to a file, import them on another machine, or reset everything
          back to defaults.
        </p>
      </div>

      <div className="grid gap-density-md sm:grid-cols-3">
        {/* Export */}
        <button
          type="button"
          onClick={handleExport}
          data-testid="preferences-export-btn"
          className={cn(
            'flex items-center justify-center gap-density-sm w-full p-density-md rounded-lg',
            'text-fluid-sm font-medium text-white',
            'transition-all duration-200 ease-[cubic-bezier(0.4,0,0.2,1)]',
            'border-2 border-comqute-border bg-comqute-surface',
            'hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.99]',
            'hover:border-comqute-cyan/30 hover:bg-comqute-card',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-comqute-cyan focus-visible:ring-offset-2 focus-visible:ring-offset-comqute-dark'
          )}
        >
          <svg
            viewBox="0 0 24 24"
            className="w-5 h-5 text-comqute-cyan flex-shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path
              d="M12 3v12m0 0l-4-4m4 4l4-4M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          Export
        </button>

        {/* Import */}
        <button
          type="button"
          onClick={handleImportClick}
          data-testid="preferences-import-btn"
          className={cn(
            'flex items-center justify-center gap-density-sm w-full p-density-md rounded-lg',
            'text-fluid-sm font-medium text-white',
            'transition-all duration-200 ease-[cubic-bezier(0.4,0,0.2,1)]',
            'border-2 border-comqute-border bg-comqute-surface',
            'hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.99]',
            'hover:border-comqute-cyan/30 hover:bg-comqute-card',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-comqute-cyan focus-visible:ring-offset-2 focus-visible:ring-offset-comqute-dark'
          )}
        >
          <svg
            viewBox="0 0 24 24"
            className="w-5 h-5 text-comqute-cyan flex-shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path
              d="M12 15V3m0 0l-4 4m4-4l4 4M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          Import
        </button>

        {/* Reset */}
        <button
          type="button"
          onClick={handleReset}
          data-testid="preferences-reset-btn"
          className={cn(
            'flex items-center justify-center gap-density-sm w-full p-density-md rounded-lg',
            'text-fluid-sm font-medium text-white',
            'transition-all duration-200 ease-[cubic-bezier(0.4,0,0.2,1)]',
            'border-2 border-comqute-border bg-comqute-surface',
            'hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.99]',
            'hover:border-comqute-fuchsia/40 hover:bg-comqute-card',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-comqute-fuchsia focus-visible:ring-offset-2 focus-visible:ring-offset-comqute-dark'
          )}
        >
          <span className="text-comqute-fuchsia flex-shrink-0">
            <TrashIcon className="w-5 h-5" />
          </span>
          Reset
        </button>
      </div>

      {/* Hidden file input for import */}
      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        onChange={handleFileChange}
        className="hidden"
        data-testid="preferences-import-input"
        aria-hidden="true"
        tabIndex={-1}
      />

      {/* Feedback */}
      {feedback && (
        <div
          role="status"
          aria-live="polite"
          data-testid="preferences-feedback"
          className={cn(
            'flex items-center gap-2 p-density-md rounded-lg border',
            feedback.type === 'success'
              ? 'bg-comqute-cyan/10 border-comqute-cyan/30 text-comqute-cyan'
              : 'bg-red-500/10 border-red-500/30 text-red-400'
          )}
        >
          {feedback.type === 'success' ? (
            <CheckCircleIcon className="w-5 h-5 flex-shrink-0" />
          ) : (
            <CloseIcon className="w-5 h-5 flex-shrink-0" />
          )}
          <span className="text-fluid-sm font-medium">{feedback.message}</span>
        </div>
      )}
    </div>
  );
}
