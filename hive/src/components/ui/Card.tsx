import { forwardRef, useCallback } from 'react';
import { cn } from '@/lib/cn';

export type CardProminence = 'primary' | 'secondary' | 'tertiary';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'outlined' | 'elevated';
  prominence?: CardProminence;
  interactive?: boolean;
  'data-testid'?: string;
}

export const Card = forwardRef<HTMLDivElement, CardProps>(
  (
    {
      className,
      variant = 'default',
      prominence,
      interactive = false,
      children,
      onClick,
      onKeyDown,
      ...props
    },
    ref
  ) => {
    // Handle keyboard interactions for interactive cards
    const handleKeyDown = useCallback(
      (e: React.KeyboardEvent<HTMLDivElement>) => {
        if (interactive && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          // Trigger onClick if provided
          onClick?.(e as unknown as React.MouseEvent<HTMLDivElement>);
        }
        // Call custom onKeyDown if provided
        onKeyDown?.(e);
      },
      [interactive, onClick, onKeyDown]
    );

    const baseStyles = cn(
      'rounded-density-xl p-density-md',
      'transition-all duration-300 ease-[cubic-bezier(0.4,0,0.2,1)]',
      'glass-panel glass-frost-overlay'
    );

    const variants = {
      default: 'bg-hive-surface/85 border border-hive-border',
      outlined: 'bg-transparent border border-hive-border',
      elevated: 'bg-hive-surface/90 border border-hive-border shadow-lg',
    };

    // Prominence styles for visual hierarchy
    const prominenceStyles: Record<CardProminence, string> = {
      // Primary: Glow border, elevated shadow - highest visual importance
      primary: cn(
        'border-cyan-500/40',
        'shadow-[0_8px_30px_-5px_rgba(0,0,0,0.5),0_0_20px_rgba(34,211,238,0.15)]',
        'animate-glow-cyan-subtle'
      ),
      // Secondary: Subtle border, standard shadow - moderate importance
      secondary: cn('border-hive-border/80', 'shadow-[0_4px_15px_-3px_rgba(0,0,0,0.4)]'),
      // Tertiary: Minimal border, no shadow - supporting information
      tertiary: cn('border-hive-border/50', 'shadow-none'),
    };

    const interactiveStyles = interactive
      ? cn(
          'cursor-pointer',
          'hover:-translate-y-0.5 hover:shadow-[0_8px_25px_-5px_rgba(0,0,0,0.5),0_0_20px_rgba(34,211,238,0.1)]',
          'hover:border-cyan-500/30',
          'active:translate-y-0 active:scale-[0.99]',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 focus-visible:ring-offset-2 focus-visible:ring-offset-comqute-darker'
        )
      : '';

    return (
      <div
        ref={ref}
        className={cn(
          baseStyles,
          variants[variant],
          prominence && prominenceStyles[prominence],
          interactiveStyles,
          className
        )}
        tabIndex={interactive ? 0 : undefined}
        role={interactive ? 'button' : undefined}
        onClick={onClick}
        onKeyDown={interactive ? handleKeyDown : onKeyDown}
        data-testid={props['data-testid'] || 'card'}
        data-prominence={prominence}
        {...props}
      >
        {children}
      </div>
    );
  }
);

Card.displayName = 'Card';

export interface CardHeaderProps extends React.HTMLAttributes<HTMLDivElement> {}

export const CardHeader = forwardRef<HTMLDivElement, CardHeaderProps>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn('flex flex-col gap-density-xs pb-density-md', className)}
      {...props}
    />
  )
);

CardHeader.displayName = 'CardHeader';

export interface CardTitleProps extends React.HTMLAttributes<HTMLHeadingElement> {}

export const CardTitle = forwardRef<HTMLHeadingElement, CardTitleProps>(
  ({ className, ...props }, ref) => (
    <h3 ref={ref} className={cn('text-fluid-lg font-semibold text-white', className)} {...props} />
  )
);

CardTitle.displayName = 'CardTitle';

export interface CardContentProps extends React.HTMLAttributes<HTMLDivElement> {}

export const CardContent = forwardRef<HTMLDivElement, CardContentProps>(
  ({ className, ...props }, ref) => <div ref={ref} className={cn('', className)} {...props} />
);

CardContent.displayName = 'CardContent';

export interface CardSectionProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Adds top border separator */
  bordered?: boolean;
}

/**
 * CardSection - Divides card content into distinct sections.
 *
 * @example
 * ```tsx
 * <Card>
 *   <CardContent>
 *     <div>Main content</div>
 *     <CardSection bordered>
 *       <div>Additional section with border</div>
 *     </CardSection>
 *   </CardContent>
 * </Card>
 * ```
 */
export const CardSection = forwardRef<HTMLDivElement, CardSectionProps>(
  ({ className, bordered = true, ...props }, ref) => (
    <div
      ref={ref}
      className={cn('pt-3 mt-3', bordered && 'border-t border-comqute-border/50', className)}
      {...props}
    />
  )
);

CardSection.displayName = 'CardSection';
