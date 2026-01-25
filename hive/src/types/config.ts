import type { OperationMode, UserSchedule, ResourceConstraints } from './worker';

export type Theme = 'light' | 'dark' | 'system';

// ============================================================================
// UI Settings Types (consolidated from stores)
// ============================================================================

/** UI density mode for adjusting spacing and sizing */
export type DensityMode = 'compact' | 'comfortable' | 'spacious';

/** Dashboard module category for organizing panels */
export type ModuleCategory = 'service' | 'market' | 'pools' | 'reputation' | 'settings';

/** Settings panel section identifiers */
export type SettingsSection = 'models' | 'testing' | 'general' | 'display' | 'network' | 'about';

/** Simple notification preferences for availability alerts */
export interface NotifyPreferences {
  general: boolean;
  network: boolean;
}

/** Electricity cost settings for profitability calculations */
export interface ElectricitySettings {
  /** User's electricity rate in cents per kWh */
  rateCentsPerKwh: number;
  /** Whether the user has manually set their electricity rate */
  isCustomRate: boolean;
}

/** Default US average electricity rate in cents per kWh (approximately $0.12/kWh) */
export const DEFAULT_ELECTRICITY_RATE_CENTS = 12;

// ============================================================================
// App Configuration Types
// ============================================================================

export interface NotificationPreferences {
  earningsMilestones: boolean;
  dailySummary: boolean;
  networkAnnouncements: boolean;
  pauseNotifications: boolean;
}

export interface UserConfig {
  firstRunCompleted: boolean;
  onboardingStep: number | null;
  selectedGpuId: string | null;
  operationMode: OperationMode;
  schedule: UserSchedule;
  constraints: ResourceConstraints;
  notificationPreferences: NotificationPreferences;
  contentFilterEnabled: boolean;
  autoStartOnBoot: boolean;
  minimizeToTray: boolean;
  theme: Theme;
}

export const defaultUserConfig: UserConfig = {
  firstRunCompleted: false,
  onboardingStep: null,
  selectedGpuId: null,
  operationMode: 'gamer',
  schedule: {
    enabled: false,
    enabledDays: [],
    activeHours: null,
    onlyWhenIdle: false,
    onlyOnAcPower: false,
  },
  constraints: {
    maxGpuTempCelsius: 80,
    maxGpuUtilization: 95,
    maxVramPercent: 90,
    maxDiskGb: 50,
    maxBandwidthMbps: null,
  },
  notificationPreferences: {
    earningsMilestones: true,
    dailySummary: false,
    networkAnnouncements: true,
    pauseNotifications: true,
  },
  contentFilterEnabled: true,
  autoStartOnBoot: false,
  minimizeToTray: true,
  theme: 'dark',
};
