import { cn } from '@/lib/cn';

interface IconProps {
  className?: string;
}

export function GpuIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={cn('w-5 h-5', className)}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <line x1="12" y1="4" x2="12" y2="20" opacity="0.5" />
      <line x1="4" y1="12" x2="20" y2="12" opacity="0.5" />
      <circle cx="8" cy="8" r="1.5" fill="currentColor" />
      <circle cx="16" cy="8" r="1.5" fill="currentColor" />
      <circle cx="8" cy="16" r="1.5" fill="currentColor" />
      <circle cx="16" cy="16" r="1.5" fill="currentColor" />
    </svg>
  );
}

export function EngineIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={cn('w-5 h-5', className)} fill="currentColor">
      <path d="M12 2L2 7v10l10 5 10-5V7L12 2zm0 2.5L19 7l-7 3.5L5 7l7-2.5zM4 8.8l7 3.5v7.2l-7-3.5V8.8zm9 10.7V12.3l7-3.5v7.2l-7 3.5z" />
    </svg>
  );
}

export function ModelIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={cn('w-5 h-5', className)}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <path d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
      <circle cx="8" cy="16" r="1" fill="currentColor" />
      <circle cx="12" cy="16" r="1" fill="currentColor" />
      <circle cx="16" cy="16" r="1" fill="currentColor" />
    </svg>
  );
}

export function WelcomeIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={cn('w-5 h-5', className)} fill="currentColor">
      <path d="M7 11.5C7 10.67 7.67 10 8.5 10S10 10.67 10 11.5V12h1v-.5c0-.83.67-1.5 1.5-1.5s1.5.67 1.5 1.5V12h1v-.5c0-.83.67-1.5 1.5-1.5s1.5.67 1.5 1.5v4.15l-1.5 2.85H8L5 13l1.5-1.5H7v0zm3 .5V8.5c0-.83.67-1.5 1.5-1.5s1.5.67 1.5 1.5V12h-3z" />
    </svg>
  );
}

export function OnboardingCheckIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={cn('w-5 h-5', className)}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}
