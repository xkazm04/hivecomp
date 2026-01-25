import { type SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement>;

const defaultProps: IconProps = {
  viewBox: '0 0 24 24',
  className: 'w-5 h-5',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
};

/** Theme/sun icon for theme customization */
export function ThemeIcon(props: IconProps) {
  return (
    <svg {...defaultProps} {...props} data-testid="icon-theme">
      <path d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707" />
      <circle cx="12" cy="12" r="4" />
    </svg>
  );
}

/** Bell/notification icon */
export function NotificationIcon(props: IconProps) {
  return (
    <svg {...defaultProps} {...props} data-testid="icon-notification">
      <path d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
    </svg>
  );
}

/** Phone icon for startup behavior */
export function PhoneIcon(props: IconProps) {
  return (
    <svg {...defaultProps} {...props} data-testid="icon-phone">
      <path d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
    </svg>
  );
}

/** Globe icon for region preferences */
export function GlobeIcon(props: IconProps) {
  return (
    <svg {...defaultProps} {...props} data-testid="icon-globe">
      <path d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9" />
    </svg>
  );
}

/** Lock/padlock icon for firewall/security */
export function LockIcon(props: IconProps) {
  return (
    <svg {...defaultProps} {...props} data-testid="icon-lock">
      <path d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
    </svg>
  );
}

/** Lightning bolt icon for bandwidth/power */
export function BoltIcon(props: IconProps) {
  return (
    <svg {...defaultProps} {...props} data-testid="icon-bolt">
      <path d="M13 10V3L4 14h7v7l9-11h-7z" />
    </svg>
  );
}

/** Checkmark icon for checkboxes */
export function CheckIcon(props: IconProps) {
  return (
    <svg {...defaultProps} {...props} strokeWidth={3} data-testid="icon-check">
      <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Circle with checkmark for success states */
export function CheckCircleIcon(props: IconProps) {
  return (
    <svg {...defaultProps} {...props} data-testid="icon-check-circle">
      <path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  );
}

/** X/close icon */
export function CloseIcon(props: IconProps) {
  return (
    <svg {...defaultProps} {...props} data-testid="icon-close">
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  );
}

/** Grid of boxes for models */
export function ModelsIcon(props: IconProps) {
  return (
    <svg {...defaultProps} {...props} data-testid="icon-models">
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </svg>
  );
}

/** Settings gear/cog icon */
export function SettingsGearIcon(props: IconProps) {
  return (
    <svg {...defaultProps} {...props} data-testid="icon-settings-gear">
      <circle cx="12" cy="12" r="3" />
      <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
    </svg>
  );
}

/** Computer monitor/display icon */
export function DisplayIcon(props: IconProps) {
  return (
    <svg {...defaultProps} {...props} data-testid="icon-display">
      <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
      <line x1="8" y1="21" x2="16" y2="21" />
      <line x1="12" y1="17" x2="12" y2="21" />
    </svg>
  );
}

/** Network nodes icon */
export function NetworkIcon(props: IconProps) {
  return (
    <svg {...defaultProps} {...props} data-testid="icon-network">
      <circle cx="12" cy="5" r="2" />
      <circle cx="5" cy="19" r="2" />
      <circle cx="19" cy="19" r="2" />
      <path d="M12 7v4M7.5 17.5l3-5M16.5 17.5l-3-5" />
    </svg>
  );
}

/** Info/about icon with circle and i */
export function InfoIcon(props: IconProps) {
  return (
    <svg {...defaultProps} {...props} data-testid="icon-info">
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="16" x2="12" y2="12" />
      <circle cx="12" cy="8" r="0.5" fill="currentColor" />
    </svg>
  );
}

/** Play/triangle icon for starting actions */
export function PlayIcon(props: IconProps) {
  return (
    <svg {...defaultProps} {...props} data-testid="icon-play">
      <polygon points="5 3 19 12 5 21 5 3" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Trash/delete icon */
export function TrashIcon(props: IconProps) {
  return (
    <svg {...defaultProps} {...props} data-testid="icon-trash">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" />
      <line x1="10" y1="11" x2="10" y2="17" />
      <line x1="14" y1="11" x2="14" y2="17" />
    </svg>
  );
}

/** Clock/time icon */
export function ClockIcon(props: IconProps) {
  return (
    <svg {...defaultProps} {...props} data-testid="icon-clock">
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  );
}

/** Test tube/beaker icon for testing section */
export function TestIcon(props: IconProps) {
  return (
    <svg {...defaultProps} {...props} data-testid="icon-test">
      <path d="M9 3h6v5l4 9a2 2 0 01-2 3H7a2 2 0 01-2-3l4-9V3z" />
      <line x1="9" y1="3" x2="15" y2="3" />
      <path d="M8 14h8" />
    </svg>
  );
}
