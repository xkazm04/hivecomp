/**
 * SettingsModule - Application settings dashboard layout
 *
 * Displays settings sections as panels:
 * - Models (primary) - AI model management
 * - Display (secondary) - UI preferences
 * - General (secondary) - App preferences
 * - Network (secondary) - Network configuration
 * - About (tertiary) - App info and version
 */
import { useState } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import { ModelsSection } from '@/components/settings/ModelsSection';
import { TestingSection } from '@/components/settings/testing';
import { DisplaySection } from '@/components/settings/DisplaySection';
import { PanelErrorBoundary } from '@/components/ErrorBoundary';
import { cn } from '@/lib/cn';

type SettingsTab = 'models' | 'testing' | 'display' | 'general' | 'network' | 'about';

interface TabConfig {
  id: SettingsTab;
  label: string;
  icon: React.ReactNode;
}

const tabs: TabConfig[] = [
  {
    id: 'models',
    label: 'Models',
    icon: (
      <svg
        viewBox="0 0 24 24"
        className="w-4 h-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
        <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
        <line x1="12" y1="22.08" x2="12" y2="12" />
      </svg>
    ),
  },
  {
    id: 'testing',
    label: 'Testing',
    icon: (
      <svg
        viewBox="0 0 24 24"
        className="w-4 h-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <path d="M9 3h6v5l4 9a2 2 0 01-2 3H7a2 2 0 01-2-3l4-9V3z" />
        <line x1="9" y1="3" x2="15" y2="3" />
        <path d="M8 14h8" />
      </svg>
    ),
  },
  {
    id: 'display',
    label: 'Display',
    icon: (
      <svg
        viewBox="0 0 24 24"
        className="w-4 h-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
        <line x1="8" y1="21" x2="16" y2="21" />
        <line x1="12" y1="17" x2="12" y2="21" />
      </svg>
    ),
  },
  {
    id: 'general',
    label: 'General',
    icon: (
      <svg
        viewBox="0 0 24 24"
        className="w-4 h-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </svg>
    ),
  },
  {
    id: 'network',
    label: 'Network',
    icon: (
      <svg
        viewBox="0 0 24 24"
        className="w-4 h-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <circle cx="12" cy="12" r="10" />
        <line x1="2" y1="12" x2="22" y2="12" />
        <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
      </svg>
    ),
  },
  {
    id: 'about',
    label: 'About',
    icon: (
      <svg
        viewBox="0 0 24 24"
        className="w-4 h-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <circle cx="12" cy="12" r="10" />
        <line x1="12" y1="16" x2="12" y2="12" />
        <line x1="12" y1="8" x2="12.01" y2="8" />
      </svg>
    ),
  },
];

export function SettingsModule() {
  const [activeTab, setActiveTab] = useState<SettingsTab>('models');

  return (
    <div
      id="settings-module"
      role="tabpanel"
      aria-labelledby="module-switcher-settings"
      className="grid grid-cols-[240px_1fr] gap-density-md h-full"
      data-testid="settings-module"
    >
      {/* Sidebar Navigation */}
      <Card prominence="secondary" className="flex flex-col">
        <CardHeader>
          <CardTitle>Settings</CardTitle>
        </CardHeader>
        <CardContent className="flex-1">
          <nav className="flex flex-col gap-1" role="tablist" aria-label="Settings sections">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                role="tab"
                aria-selected={activeTab === tab.id}
                aria-controls={`settings-panel-${tab.id}`}
                className={cn(
                  'flex items-center gap-density-sm px-density-sm py-density-xs rounded-lg',
                  'text-fluid-sm font-medium transition-all duration-200',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500',
                  activeTab === tab.id
                    ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/40'
                    : 'text-gray-400 hover:bg-comqute-card hover:text-white border border-transparent'
                )}
                data-testid={`settings-tab-${tab.id}`}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </nav>
        </CardContent>
      </Card>

      {/* Content Area */}
      <Card prominence="primary" className="flex flex-col overflow-hidden">
        <CardContent className="flex-1 overflow-auto p-density-md">
          {activeTab === 'models' && (
            <PanelErrorBoundary name="Models Settings">
              <ModelsSection />
            </PanelErrorBoundary>
          )}

          {activeTab === 'testing' && (
            <PanelErrorBoundary name="Testing">
              <TestingSection />
            </PanelErrorBoundary>
          )}

          {activeTab === 'display' && (
            <PanelErrorBoundary name="Display Settings">
              <DisplaySection />
            </PanelErrorBoundary>
          )}

          {activeTab === 'general' && (
            <PanelErrorBoundary name="General Settings">
              <GeneralSettingsPlaceholder />
            </PanelErrorBoundary>
          )}

          {activeTab === 'network' && (
            <PanelErrorBoundary name="Network Settings">
              <NetworkSettingsPlaceholder />
            </PanelErrorBoundary>
          )}

          {activeTab === 'about' && (
            <PanelErrorBoundary name="About">
              <AboutSection />
            </PanelErrorBoundary>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/** Placeholder for General Settings */
function GeneralSettingsPlaceholder() {
  return (
    <div className="space-y-density-md">
      <div>
        <h2 className="text-fluid-xl font-semibold text-white mb-2">General Settings</h2>
        <p className="text-fluid-sm text-gray-400">
          Configure application behavior and preferences.
        </p>
      </div>

      <div className="space-y-density-sm">
        <SettingRow
          label="Auto-start on system boot"
          description="Automatically launch the app when your computer starts"
        />
        <SettingRow
          label="Minimize to system tray"
          description="Keep the app running in the background when closed"
        />
        <SettingRow
          label="Content filter"
          description="Filter potentially inappropriate content from job requests"
        />
      </div>
    </div>
  );
}

/** Placeholder for Network Settings */
function NetworkSettingsPlaceholder() {
  return (
    <div className="space-y-density-md">
      <div>
        <h2 className="text-fluid-xl font-semibold text-white mb-2">Network Settings</h2>
        <p className="text-fluid-sm text-gray-400">Configure network and bandwidth preferences.</p>
      </div>

      <div className="space-y-density-sm">
        <SettingRow
          label="Bandwidth limit"
          description="Maximum bandwidth to use for uploads and downloads"
        />
        <SettingRow label="Proxy configuration" description="Configure HTTP/SOCKS proxy settings" />
      </div>
    </div>
  );
}

/** About Section */
function AboutSection() {
  return (
    <div className="space-y-density-md">
      <div>
        <h2 className="text-fluid-xl font-semibold text-white mb-2">About Comqute</h2>
        <p className="text-fluid-sm text-gray-400">
          Decentralized GPU compute network for AI workloads.
        </p>
      </div>

      <div className="space-y-density-xs">
        <div className="flex justify-between py-density-xs border-b border-comqute-border">
          <span className="text-gray-400">Version</span>
          <span className="text-white font-mono">1.0.0-beta</span>
        </div>
        <div className="flex justify-between py-density-xs border-b border-comqute-border">
          <span className="text-gray-400">Build</span>
          <span className="text-white font-mono">2024.01.10</span>
        </div>
        <div className="flex justify-between py-density-xs">
          <span className="text-gray-400">License</span>
          <span className="text-white">MIT</span>
        </div>
      </div>

      <div className="pt-density-md">
        <a
          href="https://comqute.io"
          target="_blank"
          rel="noopener noreferrer"
          className="text-cyan-400 hover:text-cyan-300 text-fluid-sm transition-colors"
        >
          Visit comqute.io &rarr;
        </a>
      </div>
    </div>
  );
}

/** Setting row component */
function SettingRow({ label, description }: { label: string; description: string }) {
  return (
    <div className="flex items-center justify-between py-density-sm border-b border-comqute-border last:border-0">
      <div>
        <div className="text-white font-medium">{label}</div>
        <div className="text-fluid-xs text-gray-500">{description}</div>
      </div>
      <div className="w-10 h-6 bg-comqute-surface rounded-full border border-comqute-border" />
    </div>
  );
}
