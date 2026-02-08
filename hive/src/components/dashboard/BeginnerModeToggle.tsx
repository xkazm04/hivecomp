import { useUISettingsStore } from '@/stores/ui-settings-store';
import { cn } from '@/lib/cn';

interface BeginnerModeToggleProps {
  className?: string;
}

export function BeginnerModeToggle({ className }: BeginnerModeToggleProps) {
  const isBeginnerMode = useUISettingsStore((s) => s.isBeginnerMode);
  const toggleBeginnerMode = useUISettingsStore((s) => s.toggleBeginnerMode);

  return (
    <button
      onClick={toggleBeginnerMode}
      className={cn(
        'flex items-center gap-density-xs px-3 py-1.5 rounded-lg text-fluid-sm font-medium',
        'transition-all duration-200 ease-out',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-comqute-cyan focus-visible:ring-offset-2 focus-visible:ring-offset-comqute-darker',
        isBeginnerMode
          ? 'bg-comqute-cyan/20 text-comqute-cyan border border-comqute-cyan/30 hover:bg-comqute-cyan/30'
          : 'bg-comqute-card text-comqute-muted border border-comqute-border hover:bg-comqute-border/50 hover:text-comqute-text',
        className
      )}
      data-testid="beginner-mode-toggle"
      aria-pressed={isBeginnerMode}
      aria-label={isBeginnerMode ? 'Switch to advanced mode' : 'Switch to beginner mode'}
      title={
        isBeginnerMode
          ? 'Currently in Beginner Mode - Click for Advanced'
          : 'Currently in Advanced Mode - Click for Beginner'
      }
    >
      {/* Icon */}
      <svg
        viewBox="0 0 24 24"
        className={cn(
          'w-4 h-4 transition-colors duration-200',
          isBeginnerMode ? 'text-comqute-cyan' : 'text-comqute-muted'
        )}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        aria-hidden="true"
      >
        {isBeginnerMode ? (
          // Simple/beginner icon - sparkles/star
          <>
            <path d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707" />
            <circle cx="12" cy="12" r="4" />
          </>
        ) : (
          // Advanced icon - grid/dashboard
          <>
            <rect x="3" y="3" width="7" height="7" rx="1" />
            <rect x="14" y="3" width="7" height="7" rx="1" />
            <rect x="3" y="14" width="7" height="7" rx="1" />
            <rect x="14" y="14" width="7" height="7" rx="1" />
          </>
        )}
      </svg>
      <span>{isBeginnerMode ? 'Simple' : 'Advanced'}</span>
    </button>
  );
}
