import { forwardRef, useCallback } from 'react';
import { cn } from '@/lib/cn';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
  'data-testid'?: string;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = 'primary',
      size = 'md',
      isLoading,
      disabled,
      children,
      onKeyDown,
      ...props
    },
    ref
  ) => {
    // Handle keyboard interactions
    const handleKeyDown = useCallback(
      (e: React.KeyboardEvent<HTMLButtonElement>) => {
        // Allow Enter and Space to trigger button click (native behavior, but ensure it works)
        if (e.key === 'Enter' || e.key === ' ') {
          // Native button behavior handles this, but we ensure focus is visible
          e.currentTarget.classList.add('ring-2', 'ring-comqute-cyan');
        }
        // Call custom onKeyDown if provided
        onKeyDown?.(e);
      },
      [onKeyDown]
    );

    // Base styles with micro-interaction transitions
    // Haptic feedback: immediate transition-in on press, 150ms transition-out for snappy feel
    const baseStyles = cn(
      'inline-flex items-center justify-center font-semibold rounded-density-lg',
      'transition-all duration-150 ease-out',
      'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-comqute-darker',
      'disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none disabled:shadow-none',
      'active:scale-[0.98] active:transition-none'
    );

    const variants = {
      primary: cn(
        'bg-hive-yellow text-hive-darker',
        'hover:bg-hive-amber hover:-translate-y-0.5 hover:shadow-[0_4px_12px_rgba(34,211,238,0.3)]',
        'focus-visible:ring-hive-yellow/50',
        // Haptic feedback: inset shadow creates physical depression illusion
        'active:translate-y-0 active:shadow-[inset_0_2px_4px_rgba(0,0,0,0.3)]'
      ),
      secondary: cn(
        'bg-hive-surface border border-hive-border text-white',
        'hover:bg-hive-border hover:border-cyan-500/30 hover:-translate-y-0.5',
        'focus-visible:ring-hive-border',
        // Haptic feedback: inset shadow creates physical depression illusion
        'active:translate-y-0 active:shadow-[inset_0_2px_4px_rgba(0,0,0,0.3)]'
      ),
      ghost: cn(
        'bg-transparent text-white',
        'hover:bg-hive-surface hover:-translate-y-0.5',
        'focus-visible:ring-hive-border',
        // Haptic feedback: subtle inner glow matching accent color
        'active:translate-y-0 active:shadow-[inset_0_0_8px_rgba(34,211,238,0.25)]'
      ),
      danger: cn(
        'bg-red-600 text-white',
        'hover:bg-red-700 hover:-translate-y-0.5 hover:shadow-[0_4px_12px_rgba(239,68,68,0.3)]',
        'focus-visible:ring-red-500/50',
        // Haptic feedback: inset shadow creates physical depression illusion
        'active:translate-y-0 active:shadow-[inset_0_2px_4px_rgba(0,0,0,0.3)]'
      ),
    };

    // Touch target sizes: WCAG 2.1 AAA requires minimum 44x44px touch targets
    // sm: min-h-11 (44px) ensures accessibility compliance
    // md/lg: naturally meet 44px requirement with their padding
    // Uses density-aware padding via CSS variables
    const sizes = {
      sm: 'px-density-sm py-density-xs text-fluid-sm min-h-11 min-w-11',
      md: 'px-density-md py-density-sm text-fluid-base min-h-11',
      lg: 'px-density-lg py-density-md text-fluid-lg min-h-11',
    };

    return (
      <button
        ref={ref}
        className={cn(baseStyles, variants[variant], sizes[size], className)}
        disabled={disabled || isLoading}
        onKeyDown={handleKeyDown}
        data-testid={props['data-testid'] || 'button'}
        {...props}
      >
        {isLoading ? (
          <>
            <svg
              className="animate-spin -ml-1 mr-2 h-4 w-4"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              />
            </svg>
            Loading...
          </>
        ) : (
          children
        )}
      </button>
    );
  }
);

Button.displayName = 'Button';
