import { useCallback, useRef, useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useSettingsStore } from '@/stores';
import { SettingsSidebar } from './SettingsSidebar';
import { ModelsSection } from './ModelsSection';
import { TestingSection } from './testing';
import { DisplaySection } from './DisplaySection';
import { CacheSection } from './CacheSection';
import { InfoTooltip } from '@/components/ui/InfoTooltip';
import {
  ThemeIcon,
  NotificationIcon,
  PhoneIcon,
  GlobeIcon,
  LockIcon,
  BoltIcon,
  CheckIcon,
  CheckCircleIcon,
  CloseIcon,
} from '@/components/ui/icons';

interface PlannedFeature {
  icon: React.ReactNode;
  title: string;
  description: string;
}

const GENERAL_PLANNED_FEATURES: PlannedFeature[] = [
  {
    icon: <ThemeIcon />,
    title: 'Theme Customization',
    description: 'Light mode, dark mode, and custom accent colors',
  },
  {
    icon: <NotificationIcon />,
    title: 'Notification Preferences',
    description: 'Customize alerts for jobs, earnings, and network status',
  },
  {
    icon: <PhoneIcon />,
    title: 'Startup Behavior',
    description: 'Launch on system startup and minimize to tray options',
  },
];

const NETWORK_PLANNED_FEATURES: PlannedFeature[] = [
  {
    icon: <GlobeIcon />,
    title: 'Region Preferences',
    description: 'Select preferred regions for job matching and lower latency',
  },
  {
    icon: <LockIcon />,
    title: 'Firewall Configuration',
    description: 'Port forwarding and UPnP settings for better connectivity',
  },
  {
    icon: <BoltIcon />,
    title: 'Bandwidth Limits',
    description: 'Set upload/download limits during peak hours',
  },
];

interface ComingSoonSectionProps {
  title: string;
  version: string;
  features: PlannedFeature[];
  notifyKey: 'general' | 'network';
}

function ComingSoonSection({ title, version, features, notifyKey }: ComingSoonSectionProps) {
  const notifyWhenAvailable = useSettingsStore((s) => s.notifyWhenAvailable);
  const setNotifyPreference = useSettingsStore((s) => s.setNotifyPreference);
  const isNotifyEnabled = notifyWhenAvailable[notifyKey];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-fluid-xl font-semibold text-white mb-density-sm">{title}</h2>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-comqute-fuchsia/20 text-comqute-fuchsia border border-comqute-fuchsia/30">
            Coming in {version}
          </span>
        </div>
      </div>

      {/* Planned Features */}
      <div className="space-y-4">
        <h3 className="text-fluid-lg font-medium text-white">What&apos;s Coming</h3>
        <div className="grid gap-density-md">
          {features.map((feature, index) => (
            <div
              key={index}
              className="p-density-md rounded-lg bg-comqute-surface border border-comqute-border"
              data-testid={`${notifyKey}-planned-feature-${index}`}
            >
              <div className="flex items-start gap-density-md">
                <span className="text-comqute-cyan flex-shrink-0 mt-0.5">{feature.icon}</span>
                <div>
                  <h4 className="text-fluid-base font-medium text-white">{feature.title}</h4>
                  <p className="text-fluid-sm text-comqute-muted mt-density-xs">
                    {feature.description}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Notify Me Checkbox */}
      <div className="pt-density-lg border-t border-comqute-border">
        <button
          onClick={() => setNotifyPreference(notifyKey, !isNotifyEnabled)}
          data-testid={`${notifyKey}-notify-toggle-btn`}
          role="checkbox"
          aria-checked={isNotifyEnabled}
          className="w-full p-density-md rounded-lg text-left transition-all duration-200 ease-[cubic-bezier(0.4,0,0.2,1)] border-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-comqute-cyan focus-visible:ring-offset-2 focus-visible:ring-offset-comqute-dark hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.99] border-comqute-border bg-comqute-surface hover:border-comqute-cyan/30 hover:bg-comqute-card"
        >
          <div className="flex items-center gap-density-md">
            {/* Checkbox */}
            <div
              className={`w-5 h-5 rounded border-2 flex items-center justify-center flex-shrink-0 transition-colors duration-200 ${
                isNotifyEnabled
                  ? 'border-comqute-fuchsia bg-comqute-fuchsia'
                  : 'border-comqute-muted bg-transparent'
              }`}
            >
              {isNotifyEnabled && <CheckIcon className="w-3.5 h-3.5 text-white" />}
            </div>

            {/* Content */}
            <div>
              <span className="text-fluid-base font-medium text-white">
                Notify me when available
              </span>
              <p className="text-fluid-sm text-comqute-muted mt-density-xs">
                Get an in-app notification when these features are released
              </p>
            </div>
          </div>
        </button>

        {isNotifyEnabled && (
          <div className="mt-density-md p-density-md rounded-lg bg-comqute-cyan/10 border border-comqute-cyan/30">
            <div className="flex items-center gap-2 text-comqute-cyan">
              <CheckCircleIcon />
              <span className="text-fluid-sm font-medium">
                You&apos;ll be notified when {version} is released!
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** Electricity rate configuration component */
function ElectricityRateConfig() {
  const electricity = useSettingsStore((s) => s.electricity);
  const setElectricityRate = useSettingsStore((s) => s.setElectricityRate);

  // Local state for the input value (in dollars per kWh for user-friendliness)
  const [inputValue, setInputValue] = useState((electricity.rateCentsPerKwh / 100).toFixed(2));

  // Track the last store value to detect external changes
  const lastRateCentsRef = useRef(electricity.rateCentsPerKwh);

  // Sync with store changes in effect - this is responding to external store changes
  useEffect(() => {
    if (lastRateCentsRef.current !== electricity.rateCentsPerKwh) {
      lastRateCentsRef.current = electricity.rateCentsPerKwh;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Intentional: syncing local state with store changes
      setInputValue((electricity.rateCentsPerKwh / 100).toFixed(2));
    }
  }, [electricity.rateCentsPerKwh]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    // Allow only valid number input
    if (/^\d*\.?\d{0,2}$/.test(value) || value === '') {
      setInputValue(value);
    }
  };

  const handleInputBlur = () => {
    const dollarValue = parseFloat(inputValue);
    if (!isNaN(dollarValue) && dollarValue >= 0) {
      // Convert dollars to cents
      const cents = Math.round(dollarValue * 100);
      setElectricityRate(cents);
    } else {
      // Reset to current store value if invalid
      setInputValue((electricity.rateCentsPerKwh / 100).toFixed(2));
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      handleInputBlur();
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-fluid-lg font-medium text-white mb-density-sm flex items-center gap-2">
          Electricity Rate
          <InfoTooltip content="Enter your local electricity rate to see net earnings after power costs in the earnings panel." />
        </h3>
        <p className="text-fluid-sm text-comqute-muted mb-density-md">
          Set your electricity cost to calculate profitability after power expenses.
        </p>
      </div>

      <div className="flex items-center gap-density-md">
        <div className="relative flex-1 max-w-xs">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-fluid-base">
            $
          </span>
          <input
            type="text"
            inputMode="decimal"
            value={inputValue}
            onChange={handleInputChange}
            onBlur={handleInputBlur}
            onKeyDown={handleKeyDown}
            className="w-full pl-7 pr-20 py-2 bg-comqute-surface border border-comqute-border rounded-lg text-white text-fluid-base focus:outline-none focus:ring-2 focus:ring-comqute-cyan focus:border-transparent transition-all"
            placeholder="0.12"
            data-testid="electricity-rate-input"
            aria-label="Electricity rate in dollars per kWh"
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 text-fluid-sm">
            per kWh
          </span>
        </div>
      </div>

      {/* Helpful context */}
      <div className="p-density-md rounded-lg bg-comqute-surface/50 border border-comqute-border/50">
        <p className="text-fluid-xs text-comqute-muted">
          The average US residential electricity rate is approximately $0.12/kWh. Check your utility
          bill for your actual rate.
        </p>
        {electricity.isCustomRate && (
          <p
            className="text-fluid-xs text-emerald-400 mt-density-xs"
            data-testid="custom-rate-indicator"
          >
            Using your custom rate: ${(electricity.rateCentsPerKwh / 100).toFixed(2)}/kWh
          </p>
        )}
      </div>
    </div>
  );
}

function GeneralSection() {
  return (
    <div className="space-y-8">
      {/* Active settings */}
      <div>
        <h2 className="text-fluid-xl font-semibold text-white mb-density-md">General Settings</h2>
        <ElectricityRateConfig />
      </div>

      {/* Divider */}
      <div className="border-t border-comqute-border" />

      {/* Coming soon features */}
      <ComingSoonSection
        title="More Features Coming"
        version="v1.2"
        features={GENERAL_PLANNED_FEATURES}
        notifyKey="general"
      />
    </div>
  );
}

function NetworkSection() {
  return (
    <ComingSoonSection
      title="Network Settings"
      version="v1.3"
      features={NETWORK_PLANNED_FEATURES}
      notifyKey="network"
    />
  );
}

function AboutSection() {
  return (
    <div>
      <h2 className="text-xl font-semibold text-white mb-4">About Comqute</h2>
      <div className="space-y-4">
        <div>
          <p className="text-2xl font-bold text-gradient mb-2">Comqute</p>
          <p className="text-comqute-muted">Version 0.1.0</p>
        </div>
        <div className="text-sm text-comqute-muted space-y-2">
          <p>Decentralized GPU compute network for AI inference.</p>
          <p>Earn rewards by contributing your GPU power to the network.</p>
        </div>
      </div>
    </div>
  );
}

export function SettingsPage() {
  const isOpen = useSettingsStore((s) => s.isOpen);
  const closeSettings = useSettingsStore((s) => s.closeSettings);
  const currentSection = useSettingsStore((s) => s.currentSection);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Handle Escape key to close settings
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        e.preventDefault();
        closeSettings();
      }
    },
    [isOpen, closeSettings]
  );

  // Add global keyboard listener for Escape key
  useEffect(() => {
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
      // Focus the close button when modal opens for better accessibility
      setTimeout(() => {
        closeButtonRef.current?.focus();
      }, 100);
    }
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, handleKeyDown]);

  // Handle Tab key trapping within modal
  const handleContainerKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Tab' && containerRef.current) {
      const focusableElements = containerRef.current.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      );
      const firstElement = focusableElements[0];
      const lastElement = focusableElements[focusableElements.length - 1];

      if (e.shiftKey && document.activeElement === firstElement) {
        e.preventDefault();
        lastElement?.focus();
      } else if (!e.shiftKey && document.activeElement === lastElement) {
        e.preventDefault();
        firstElement?.focus();
      }
    }
  }, []);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex"
          role="dialog"
          aria-modal="true"
          aria-labelledby="settings-title"
        >
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={closeSettings}
            aria-hidden="true"
          />

          {/* Settings Panel */}
          <motion.div
            ref={containerRef}
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 25, stiffness: 200 }}
            className="relative w-full h-full bg-comqute-dark flex focus-trap-container"
            onKeyDown={handleContainerKeyDown}
            data-testid="settings-panel"
          >
            {/* Close button - min 44x44px touch target for WCAG 2.1 AAA */}
            <button
              ref={closeButtonRef}
              onClick={closeSettings}
              className="absolute top-4 right-4 z-10 min-w-11 min-h-11 p-3 text-comqute-muted rounded-lg transition-all duration-200 ease-[cubic-bezier(0.4,0,0.2,1)] hover:text-white hover:bg-comqute-surface hover:scale-110 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-comqute-fuchsia focus-visible:ring-offset-2 focus-visible:ring-offset-comqute-dark flex items-center justify-center"
              data-testid="settings-close-btn"
              aria-label="Close settings"
            >
              <CloseIcon />
            </button>

            {/* Sidebar */}
            <SettingsSidebar />

            {/* Content */}
            <div className="flex-1 p-6 overflow-auto custom-scrollbar">
              {currentSection === 'models' && <ModelsSection />}
              {currentSection === 'testing' && <TestingSection />}
              {currentSection === 'general' && <GeneralSection />}
              {currentSection === 'display' && <DisplaySection />}
              {/* 'cache' is a UI-only section key not present in the store union */}
              {(currentSection as string) === 'cache' && <CacheSection />}
              {currentSection === 'network' && <NetworkSection />}
              {currentSection === 'about' && <AboutSection />}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
