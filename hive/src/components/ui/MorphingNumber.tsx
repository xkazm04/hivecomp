import { useEffect, useRef, useState } from 'react';

export interface MorphingNumberProps {
  /** The value to display */
  value: number;
  /** Format function to apply before displaying (e.g., formatCurrency, formatNumber) */
  format?: (value: number) => string;
  /** Animation duration in milliseconds */
  duration?: number;
  /** Additional CSS classes */
  className?: string;
  /** Test ID for automated testing */
  'data-testid'?: string;
}

/**
 * A number display component that smoothly animates between values.
 * Uses requestAnimationFrame to animate each digit rolling through intermediate values.
 */
export function MorphingNumber({
  value,
  format = (v) => v.toString(),
  duration = 300,
  className = '',
  'data-testid': testId,
}: MorphingNumberProps) {
  const [displayValue, setDisplayValue] = useState(value);
  const animationRef = useRef<number | null>(null);
  const startValueRef = useRef(value);
  const startTimeRef = useRef<number | null>(null);

  useEffect(() => {
    // Cancel any existing animation
    if (animationRef.current !== null) {
      cancelAnimationFrame(animationRef.current);
    }

    // Store starting values
    startValueRef.current = displayValue;
    startTimeRef.current = null;

    // Easing function for smooth deceleration
    const easeOutCubic = (t: number): number => {
      return 1 - Math.pow(1 - t, 3);
    };

    const animate = (timestamp: number) => {
      if (startTimeRef.current === null) {
        startTimeRef.current = timestamp;
      }

      const elapsed = timestamp - startTimeRef.current;
      const progress = Math.min(elapsed / duration, 1);
      const easedProgress = easeOutCubic(progress);

      const startVal = startValueRef.current;
      const diff = value - startVal;
      const currentValue = startVal + diff * easedProgress;

      // For currency values (typically in cents), keep as integer during animation
      // For percentages/integers, also round to avoid decimal jitter
      const isLikelyCurrency = Math.abs(value) > 10 && Number.isInteger(value);
      const isPercentage = Math.abs(value) <= 100 && Number.isInteger(value);

      if (isLikelyCurrency || isPercentage) {
        setDisplayValue(Math.round(currentValue));
      } else {
        // For decimal values, maintain precision
        const decimalPlaces = (value.toString().split('.')[1] || '').length;
        setDisplayValue(Number(currentValue.toFixed(Math.max(decimalPlaces, 2))));
      }

      if (progress < 1) {
        animationRef.current = requestAnimationFrame(animate);
      } else {
        // Ensure we end exactly on the target value
        setDisplayValue(value);
        animationRef.current = null;
      }
    };

    // Only animate if value actually changed
    if (value !== displayValue) {
      animationRef.current = requestAnimationFrame(animate);
    }

    return () => {
      if (animationRef.current !== null) {
        cancelAnimationFrame(animationRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, duration]);

  return (
    <span
      className={`tabular-nums ${className}`}
      data-testid={testId}
      aria-live="polite"
      aria-atomic="true"
    >
      {format(displayValue)}
    </span>
  );
}
