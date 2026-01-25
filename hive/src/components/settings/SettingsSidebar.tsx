import { useCallback, useRef } from 'react';
import { cn } from '@/lib/cn';
import { useSettingsStore, type SettingsSection } from '@/stores';
import {
  ModelsIcon,
  TestIcon,
  SettingsGearIcon,
  DisplayIcon,
  NetworkIcon,
  InfoIcon,
} from '@/components/ui/icons';

interface NavItem {
  key: SettingsSection;
  label: string;
  icon: React.ReactNode;
}

const NAV_ITEMS: NavItem[] = [
  {
    key: 'models',
    label: 'Models',
    icon: <ModelsIcon />,
  },
  {
    key: 'testing',
    label: 'Testing',
    icon: <TestIcon />,
  },
  {
    key: 'general',
    label: 'General',
    icon: <SettingsGearIcon />,
  },
  {
    key: 'display',
    label: 'Display',
    icon: <DisplayIcon />,
  },
  {
    key: 'network',
    label: 'Network',
    icon: <NetworkIcon />,
  },
  {
    key: 'about',
    label: 'About',
    icon: <InfoIcon />,
  },
];

export function SettingsSidebar() {
  const currentSection = useSettingsStore((s) => s.currentSection);
  const setSection = useSettingsStore((s) => s.setSection);
  const navRef = useRef<HTMLDivElement>(null);

  // Handle arrow key navigation
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
      const items = NAV_ITEMS;
      let newIndex = currentIndex;

      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        e.preventDefault();
        newIndex = (currentIndex + 1) % items.length;
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
        e.preventDefault();
        newIndex = (currentIndex - 1 + items.length) % items.length;
      } else if (e.key === 'Home') {
        e.preventDefault();
        newIndex = 0;
      } else if (e.key === 'End') {
        e.preventDefault();
        newIndex = items.length - 1;
      }

      if (newIndex !== currentIndex) {
        // Focus the new button
        const buttons = navRef.current?.querySelectorAll<HTMLButtonElement>('button');
        buttons?.[newIndex]?.focus();
        // Also update the section
        setSection(items[newIndex].key);
      }
    },
    [setSection]
  );

  return (
    <div className="w-48 bg-comqute-darker border-r border-comqute-border flex flex-col">
      <div className="p-4 border-b border-comqute-border">
        <h2 id="settings-title" className="text-lg font-semibold text-white">
          Settings
        </h2>
      </div>
      <nav ref={navRef} className="flex-1 p-2" role="navigation" aria-label="Settings navigation">
        {NAV_ITEMS.map((item, index) => (
          <button
            key={item.key}
            onClick={() => setSection(item.key)}
            onKeyDown={(e) => handleKeyDown(e, index)}
            data-testid={`settings-nav-${item.key}-btn`}
            aria-current={currentSection === item.key ? 'page' : undefined}
            className={cn(
              // min-h-11 ensures 44px touch target for WCAG 2.1 AAA compliance
              'w-full min-h-11 flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium',
              'transition-all duration-200 ease-[cubic-bezier(0.4,0,0.2,1)]',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-comqute-cyan',
              currentSection === item.key
                ? 'bg-comqute-fuchsia/10 text-comqute-fuchsia'
                : cn(
                    'text-comqute-muted',
                    'hover:bg-comqute-surface hover:text-white hover:translate-x-0.5',
                    'active:translate-x-0 active:scale-[0.98]'
                  )
            )}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
