import { useDensityStore, type DensityMode, useDisplayStore } from '@/stores';
import { cn } from '@/lib/cn';
import { PreferencesBackupSection } from './PreferencesBackupSection';

interface DensityOption {
  value: DensityMode;
  label: string;
  description: string;
  icon: React.ReactNode;
}

const DENSITY_OPTIONS: DensityOption[] = [
  {
    value: 'compact',
    label: 'Compact',
    description: 'Smaller text and tighter spacing for maximum information density',
    icon: (
      <svg
        viewBox="0 0 24 24"
        className="w-5 h-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <line x1="4" y1="6" x2="20" y2="6" />
        <line x1="4" y1="10" x2="20" y2="10" />
        <line x1="4" y1="14" x2="20" y2="14" />
        <line x1="4" y1="18" x2="20" y2="18" />
      </svg>
    ),
  },
  {
    value: 'comfortable',
    label: 'Comfortable',
    description: 'Balanced text size and spacing for everyday use',
    icon: (
      <svg
        viewBox="0 0 24 24"
        className="w-5 h-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <line x1="4" y1="5" x2="20" y2="5" />
        <line x1="4" y1="10" x2="20" y2="10" />
        <line x1="4" y1="15" x2="20" y2="15" />
        <line x1="4" y1="20" x2="20" y2="20" />
      </svg>
    ),
  },
  {
    value: 'spacious',
    label: 'Spacious',
    description: 'Larger text and more padding for improved readability',
    icon: (
      <svg
        viewBox="0 0 24 24"
        className="w-5 h-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <line x1="4" y1="4" x2="20" y2="4" />
        <line x1="4" y1="12" x2="20" y2="12" />
        <line x1="4" y1="20" x2="20" y2="20" />
      </svg>
    ),
  },
];

export function DisplaySection() {
  const density = useDensityStore((s) => s.density);
  const setDensity = useDensityStore((s) => s.setDensity);
  const showPanelConnections = useDisplayStore((s) => s.showPanelConnections);
  const setShowPanelConnections = useDisplayStore((s) => s.setShowPanelConnections);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-fluid-xl font-semibold text-white mb-density-sm">Display Settings</h2>
        <p className="text-fluid-sm text-comqute-muted">
          Customize how content is displayed in the application.
        </p>
      </div>

      {/* Density Preference Section */}
      <div className="space-y-4">
        <div>
          <h3 className="text-fluid-lg font-medium text-white mb-density-xs">Display Density</h3>
          <p className="text-fluid-sm text-comqute-muted">
            Choose how much information fits on screen. Affects font sizes, spacing, and component
            padding throughout the app.
          </p>
        </div>

        <div
          className="grid gap-density-md"
          role="radiogroup"
          aria-label="Display density preference"
        >
          {DENSITY_OPTIONS.map((option) => (
            <button
              key={option.value}
              onClick={() => setDensity(option.value)}
              data-testid={`density-option-${option.value}-btn`}
              role="radio"
              aria-checked={density === option.value}
              className={cn(
                'w-full p-density-md rounded-lg text-left',
                'transition-all duration-200 ease-[cubic-bezier(0.4,0,0.2,1)]',
                'border-2',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-comqute-cyan focus-visible:ring-offset-2 focus-visible:ring-offset-comqute-dark',
                'hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.99]',
                density === option.value
                  ? 'border-comqute-fuchsia bg-comqute-fuchsia/10'
                  : 'border-comqute-border bg-comqute-surface hover:border-comqute-cyan/30 hover:bg-comqute-card'
              )}
            >
              <div className="flex items-start gap-density-md">
                {/* Selection indicator */}
                <div
                  className={cn(
                    'w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 mt-0.5',
                    'transition-colors duration-200',
                    density === option.value
                      ? 'border-comqute-fuchsia bg-comqute-fuchsia'
                      : 'border-comqute-muted'
                  )}
                >
                  {density === option.value && <div className="w-2 h-2 rounded-full bg-white" />}
                </div>

                {/* Content */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-density-sm">
                    <span
                      className={cn(
                        'transition-colors duration-200',
                        density === option.value ? 'text-comqute-fuchsia' : 'text-comqute-muted'
                      )}
                    >
                      {option.icon}
                    </span>
                    <span
                      className={cn(
                        'text-fluid-base font-medium',
                        density === option.value ? 'text-white' : 'text-comqute-text'
                      )}
                    >
                      {option.label}
                    </span>
                  </div>
                  <p className="text-fluid-sm text-comqute-muted mt-density-xs">
                    {option.description}
                  </p>
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Preview Section */}
      <div className="space-y-4 pt-density-lg border-t border-comqute-border">
        <h3 className="text-fluid-lg font-medium text-white">Preview</h3>
        <div className="bg-comqute-surface rounded-lg p-density-md border border-comqute-border">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-fluid-base text-white font-medium">Sample Text</span>
              <span className="text-fluid-sm text-comqute-cyan">Active</span>
            </div>
            <p className="text-fluid-sm text-comqute-muted">
              This is a preview of how text will appear throughout the application. The density
              setting affects font sizes, line heights, and spacing between elements.
            </p>
            <div className="flex gap-density-sm">
              <button
                type="button"
                className="px-density-md py-density-sm text-fluid-sm bg-comqute-fuchsia text-comqute-darker rounded-lg font-medium"
                data-testid="display-preview-primary-btn"
              >
                Primary Button
              </button>
              <button
                type="button"
                className="px-density-md py-density-sm text-fluid-sm bg-comqute-surface border border-comqute-border text-white rounded-lg font-medium"
                data-testid="display-preview-secondary-btn"
              >
                Secondary
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Panel Connection Lines Section */}
      <div className="space-y-4 pt-density-lg border-t border-comqute-border">
        <div>
          <h3 className="text-fluid-lg font-medium text-white mb-density-xs">Panel Connections</h3>
          <p className="text-fluid-sm text-comqute-muted">
            Show visual connection lines between related dashboard panels when hovering to
            understand data flow relationships.
          </p>
        </div>

        <button
          onClick={() => setShowPanelConnections(!showPanelConnections)}
          data-testid="panel-connections-toggle-btn"
          role="switch"
          aria-checked={showPanelConnections}
          className={cn(
            'w-full p-density-md rounded-lg text-left',
            'transition-all duration-200 ease-[cubic-bezier(0.4,0,0.2,1)]',
            'border-2',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-comqute-cyan focus-visible:ring-offset-2 focus-visible:ring-offset-comqute-dark',
            'hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.99]',
            showPanelConnections
              ? 'border-comqute-fuchsia bg-comqute-fuchsia/10'
              : 'border-comqute-border bg-comqute-surface hover:border-comqute-cyan/30 hover:bg-comqute-card'
          )}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-density-md">
              {/* Icon */}
              <span
                className={cn(
                  'transition-colors duration-200',
                  showPanelConnections ? 'text-comqute-fuchsia' : 'text-comqute-muted'
                )}
              >
                <svg
                  viewBox="0 0 24 24"
                  className="w-5 h-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M4 6h2" strokeLinecap="round" />
                  <path d="M6 6h14" strokeLinecap="round" strokeDasharray="4 2" />
                  <circle cx="4" cy="6" r="2" fill="currentColor" />
                  <circle cx="20" cy="6" r="2" fill="currentColor" />
                  <path d="M4 18h2" strokeLinecap="round" />
                  <path d="M6 18h14" strokeLinecap="round" strokeDasharray="4 2" />
                  <circle cx="4" cy="18" r="2" fill="currentColor" />
                  <circle cx="20" cy="18" r="2" fill="currentColor" />
                  <path d="M4 8v2" strokeLinecap="round" />
                  <path d="M4 10v6" strokeLinecap="round" strokeDasharray="4 2" />
                  <path d="M20 8v2" strokeLinecap="round" />
                  <path d="M20 10v6" strokeLinecap="round" strokeDasharray="4 2" />
                </svg>
              </span>

              {/* Content */}
              <div>
                <span
                  className={cn(
                    'text-fluid-base font-medium',
                    showPanelConnections ? 'text-white' : 'text-comqute-text'
                  )}
                >
                  Show Panel Connection Lines
                </span>
                <p className="text-fluid-sm text-comqute-muted mt-density-xs">
                  Hover over panels to see dashed lines showing how they relate to each other
                </p>
              </div>
            </div>

            {/* Toggle indicator */}
            <div
              className={cn(
                'w-12 h-6 rounded-full p-1 transition-colors duration-200',
                showPanelConnections ? 'bg-comqute-fuchsia' : 'bg-comqute-border'
              )}
            >
              <div
                className={cn(
                  'w-4 h-4 rounded-full bg-white transition-transform duration-200',
                  showPanelConnections ? 'translate-x-6' : 'translate-x-0'
                )}
              />
            </div>
          </div>
        </button>
      </div>

      {/* Typography Scale Preview */}
      <div className="space-y-4">
        <h3 className="text-fluid-lg font-medium text-white">Typography Scale</h3>
        <div className="bg-comqute-surface rounded-lg p-density-md border border-comqute-border space-y-3">
          <div className="text-fluid-4xl font-bold text-white">Heading 4XL</div>
          <div className="text-fluid-3xl font-bold text-white">Heading 3XL</div>
          <div className="text-fluid-2xl font-semibold text-white">Heading 2XL</div>
          <div className="text-fluid-xl font-semibold text-white">Heading XL</div>
          <div className="text-fluid-lg font-medium text-white">Heading LG</div>
          <div className="text-fluid-base text-comqute-text">Body text (base)</div>
          <div className="text-fluid-sm text-comqute-muted">Small text</div>
          <div className="text-fluid-xs text-comqute-muted">Extra small text</div>
        </div>
      </div>

      {/* Backup / Import / Reset preferences */}
      <PreferencesBackupSection />
    </div>
  );
}
