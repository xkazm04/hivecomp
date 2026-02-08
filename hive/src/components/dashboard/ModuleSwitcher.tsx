/**
 * ModuleSwitcher - Dashboard module category switcher
 *
 * Displays in the header center, allowing users to switch between
 * Service (default) and Market module views.
 */
import { cn } from '@/lib/cn';
import { useUISettingsStore } from '@/stores/ui-settings-store';
import type { ModuleCategory } from '@/types/config';

interface ModuleConfig {
  id: ModuleCategory;
  label: string;
  icon: React.ReactNode;
}

const modules: ModuleConfig[] = [
  {
    id: 'service',
    label: 'Service',
    icon: (
      <svg
        viewBox="0 0 24 24"
        className="w-5 h-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x="2" y="2" width="20" height="8" rx="2" ry="2" />
        <rect x="2" y="14" width="20" height="8" rx="2" ry="2" />
        <line x1="6" y1="6" x2="6.01" y2="6" />
        <line x1="6" y1="18" x2="6.01" y2="18" />
      </svg>
    ),
  },
  {
    id: 'market',
    label: 'Market',
    icon: (
      <svg
        viewBox="0 0 24 24"
        className="w-5 h-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" />
        <polyline points="17 6 23 6 23 12" />
      </svg>
    ),
  },
  {
    id: 'pools',
    label: 'Pools',
    icon: (
      <svg
        viewBox="0 0 24 24"
        className="w-5 h-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="12" cy="8" r="4" />
        <path d="M4 20c0-4 4-6 8-6s8 2 8 6" />
        <circle cx="18" cy="10" r="3" strokeWidth="1.5" />
        <circle cx="6" cy="10" r="3" strokeWidth="1.5" />
      </svg>
    ),
  },
  {
    id: 'reputation',
    label: 'Reputation',
    icon: (
      <svg
        viewBox="0 0 24 24"
        className="w-5 h-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
        <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
        <path d="M4 22h16" />
        <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
        <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
        <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
      </svg>
    ),
  },
  {
    id: 'settings',
    label: 'Settings',
    icon: (
      <svg
        viewBox="0 0 24 24"
        className="w-5 h-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 01-2-2 2 2 0 012-2h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z" />
      </svg>
    ),
  },
];

/** Modules visible in beginner mode */
const BEGINNER_MODULES: Set<ModuleCategory> = new Set(['service', 'settings']);

export function ModuleSwitcher() {
  const activeModule = useUISettingsStore((s) => s.activeModule);
  const setActiveModule = useUISettingsStore((s) => s.setActiveModule);
  const isBeginnerMode = useUISettingsStore((s) => s.isBeginnerMode);

  const visibleModules = isBeginnerMode
    ? modules.filter((m) => BEGINNER_MODULES.has(m.id))
    : modules;

  return (
    <div className="flex items-center gap-density-xs" role="tablist" aria-label="Dashboard modules">
      {visibleModules.map((module) => {
        const isActive = activeModule === module.id;

        return (
          <button
            key={module.id}
            onClick={() => setActiveModule(module.id)}
            role="tab"
            aria-selected={isActive}
            aria-controls={`${module.id}-module`}
            className={cn(
              'flex flex-col items-center gap-1 px-density-md py-density-sm rounded-lg',
              'transition-all duration-200 min-w-[72px]',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 focus-visible:ring-offset-2 focus-visible:ring-offset-comqute-darker',
              isActive
                ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/40'
                : 'text-comqute-muted hover:bg-comqute-card hover:text-white border border-transparent'
            )}
            data-testid={`module-switcher-${module.id}`}
          >
            {module.icon}
            <span className="text-xs font-medium">{module.label}</span>
          </button>
        );
      })}
    </div>
  );
}
