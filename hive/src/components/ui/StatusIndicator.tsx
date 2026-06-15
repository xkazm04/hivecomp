import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import type { WorkerStatus } from '@/types/worker';

export interface StatusIndicatorProps {
  status: WorkerStatus;
  showLabel?: boolean;
  showIcon?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

// SVG Icons for color-blind accessibility
// Each status has a distinct shape that works in grayscale
const StatusIcons: Record<WorkerStatus, (className: string) => ReactNode> = {
  // Checkmark in circle - universally recognized as success/active
  working: (className: string) => (
    <svg className={className} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle
        cx="8"
        cy="8"
        r="7"
        stroke="currentColor"
        strokeWidth="1.5"
        fill="currentColor"
        fillOpacity="0.2"
      />
      <path
        d="M5 8l2 2 4-4"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ),
  // Pause bars - standard pause symbol
  paused: (className: string) => (
    <svg className={className} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle
        cx="8"
        cy="8"
        r="7"
        stroke="currentColor"
        strokeWidth="1.5"
        fill="currentColor"
        fillOpacity="0.2"
      />
      <rect x="5" y="5" width="2" height="6" fill="currentColor" rx="0.5" />
      <rect x="9" y="5" width="2" height="6" fill="currentColor" rx="0.5" />
    </svg>
  ),
  // Warning triangle - universal warning/error symbol
  error: (className: string) => (
    <svg className={className} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M8 1.5L14.5 13H1.5L8 1.5Z"
        stroke="currentColor"
        strokeWidth="1.5"
        fill="currentColor"
        fillOpacity="0.2"
        strokeLinejoin="round"
      />
      <path d="M8 6v3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="8" cy="11" r="0.75" fill="currentColor" />
    </svg>
  ),
  // Circle with dot - ready/standby state
  idle: (className: string) => (
    <svg className={className} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle
        cx="8"
        cy="8"
        r="7"
        stroke="currentColor"
        strokeWidth="1.5"
        fill="currentColor"
        fillOpacity="0.2"
      />
      <circle cx="8" cy="8" r="2.5" fill="currentColor" />
    </svg>
  ),
  // Loading spinner with dots - initializing state
  initializing: (className: string) => (
    <svg
      className={cn(className, 'animate-spin')}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="8" cy="8" r="7" stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.3" />
      <path d="M8 1a7 7 0 0 1 7 7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  ),
  // Minus/disabled circle - disabled/offline state
  disabled: (className: string) => (
    <svg className={className} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle
        cx="8"
        cy="8"
        r="7"
        stroke="currentColor"
        strokeWidth="1.5"
        fill="currentColor"
        fillOpacity="0.1"
        strokeDasharray="2 2"
      />
      <path d="M5 8h6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  ),
  // Gaming controller - gaming mode
  gaming: (className: string) => (
    <svg className={className} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle
        cx="8"
        cy="8"
        r="7"
        stroke="currentColor"
        strokeWidth="1.5"
        fill="currentColor"
        fillOpacity="0.2"
      />
      <rect x="4" y="6" width="8" height="4" rx="1" stroke="currentColor" strokeWidth="1" />
      <circle cx="6" cy="8" r="1" fill="currentColor" />
      <circle cx="10" cy="8" r="1" fill="currentColor" />
    </svg>
  ),
  // Hourglass / draining icon
  draining: (className: string) => (
    <svg className={className} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle
        cx="8"
        cy="8"
        r="7"
        stroke="currentColor"
        strokeWidth="1.5"
        fill="currentColor"
        fillOpacity="0.2"
      />
      <path
        d="M5 4h6M5 12h6M5 4c0 2 3 3 3 4s-3 2-3 4M11 4c0 2-3 3-3 4s3 2 3 4"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ),
  // Thermometer/limit icon - constraint violation
  constraintviolation: (className: string) => (
    <svg className={className} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle
        cx="8"
        cy="8"
        r="7"
        stroke="currentColor"
        strokeWidth="1.5"
        fill="currentColor"
        fillOpacity="0.2"
      />
      <path
        d="M8 3v5M6 10.5a2 2 0 1 0 4 0 2 2 0 0 0-4 0z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  ),
};

interface StatusConfigItem {
  color: string;
  textColor: string;
  label: string;
  animate: boolean;
  breathe: boolean;
  ariaLabel: string;
}

const statusConfig: Record<WorkerStatus, StatusConfigItem> = {
  initializing: {
    color: 'bg-gray-400',
    textColor: 'text-gray-400',
    label: 'Initializing',
    animate: true,
    breathe: false,
    ariaLabel: 'Status: Initializing - Worker is starting up',
  },
  idle: {
    color: 'bg-blue-400',
    textColor: 'text-blue-400',
    label: 'Ready',
    animate: false,
    breathe: true,
    ariaLabel: 'Status: Ready - Worker is idle and waiting for jobs',
  },
  working: {
    color: 'bg-status-earning',
    textColor: 'text-status-earning',
    label: 'Earning',
    animate: true,
    breathe: false,
    ariaLabel: 'Status: Earning - Worker is actively processing jobs',
  },
  paused: {
    color: 'bg-status-paused',
    textColor: 'text-status-paused',
    label: 'Paused',
    animate: false,
    breathe: false,
    ariaLabel: 'Status: Paused - Worker is temporarily stopped',
  },
  gaming: {
    color: 'bg-purple-400',
    textColor: 'text-purple-400',
    label: 'Gaming',
    animate: false,
    breathe: false,
    ariaLabel: 'Status: Gaming - Worker is paused for gaming mode',
  },
  constraintviolation: {
    color: 'bg-orange-400',
    textColor: 'text-orange-400',
    label: 'Throttled',
    animate: true,
    breathe: false,
    ariaLabel:
      'Status: Constraint Violation - Worker is paused due to temperature or utilization limits',
  },
  draining: {
    color: 'bg-amber-400',
    textColor: 'text-amber-400',
    label: 'Draining',
    animate: true,
    breathe: false,
    ariaLabel:
      'Status: Draining - Worker is finishing its current job and will then go offline',
  },
  disabled: {
    color: 'bg-status-offline',
    textColor: 'text-status-offline',
    label: 'Disabled',
    animate: false,
    breathe: false,
    ariaLabel: 'Status: Disabled - Worker is offline',
  },
  error: {
    color: 'bg-status-error',
    textColor: 'text-status-error',
    label: 'Error',
    animate: false,
    breathe: false,
    ariaLabel: 'Status: Error - Worker encountered a problem',
  },
};

export function StatusIndicator({
  status,
  showLabel = true,
  showIcon = true,
  size = 'md',
}: StatusIndicatorProps) {
  const config = statusConfig[status];
  const IconComponent = StatusIcons[status];

  const iconSizes = {
    sm: 'w-3 h-3',
    md: 'w-4 h-4',
    lg: 'w-5 h-5',
  };

  const dotSizes = {
    sm: 'w-2 h-2',
    md: 'w-3 h-3',
    lg: 'w-4 h-4',
  };

  const labelSizes = {
    sm: 'text-xs',
    md: 'text-sm',
    lg: 'text-base',
  };

  // Determine which animation class to apply
  const getAnimationClass = () => {
    if (config.breathe) {
      return 'animate-breathe-glow';
    }
    if (config.animate && status !== 'initializing') {
      return 'animate-pulse';
    }
    return '';
  };

  const animationClass = getAnimationClass();

  return (
    <div
      className="flex items-center gap-2"
      role="status"
      aria-label={config.ariaLabel}
      data-testid={`status-indicator-${status}`}
    >
      {showIcon ? (
        <span className={cn(config.textColor, iconSizes[size], animationClass)}>
          {IconComponent('w-full h-full')}
        </span>
      ) : (
        <span
          className={cn(
            'rounded-full',
            dotSizes[size],
            config.color,
            config.breathe ? 'animate-breathe' : config.animate && 'animate-pulse'
          )}
          aria-hidden="true"
        />
      )}
      {showLabel && (
        <span className={cn('text-white font-medium', labelSizes[size])}>{config.label}</span>
      )}
    </div>
  );
}
