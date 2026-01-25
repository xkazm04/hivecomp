import { useState, useRef, useCallback, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/cn';

export interface InfoTooltipProps {
  /** The explanation text to display */
  content: React.ReactNode;
  /** Placement of the tooltip */
  placement?: 'top' | 'bottom' | 'left' | 'right';
  /** Delay before showing tooltip (ms) */
  delay?: number;
  /** Additional class names for the tooltip */
  className?: string;
  /** Size of the info icon */
  iconSize?: 'sm' | 'md' | 'lg';
  /** Test ID for the tooltip trigger */
  'data-testid'?: string;
}

/**
 * InfoTooltip - A tooltip with an info icon trigger for explaining settings.
 *
 * Used to provide contextual help and explanations for complex settings
 * without cluttering the UI.
 */
export function InfoTooltip({
  content,
  placement = 'top',
  delay = 200,
  className,
  iconSize = 'sm',
  'data-testid': testId,
}: InfoTooltipProps) {
  const [isVisible, setIsVisible] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleMouseEnter = useCallback(() => {
    timeoutRef.current = setTimeout(() => {
      setIsVisible(true);
    }, delay);
  }, [delay]);

  const handleMouseLeave = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }
    setIsVisible(false);
  }, []);

  const handleFocus = useCallback(() => {
    setIsVisible(true);
  }, []);

  const handleBlur = useCallback(() => {
    setIsVisible(false);
  }, []);

  const handleClick = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsVisible((prev) => !prev);
  }, []);

  useEffect(() => {
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  const sizeClasses = {
    sm: 'w-4 h-4',
    md: 'w-5 h-5',
    lg: 'w-6 h-6',
  };

  const placementStyles = {
    top: 'bottom-full left-1/2 -translate-x-1/2 mb-2',
    bottom: 'top-full left-1/2 -translate-x-1/2 mt-2',
    left: 'right-full top-1/2 -translate-y-1/2 mr-2',
    right: 'left-full top-1/2 -translate-y-1/2 ml-2',
  };

  const motionVariants = {
    top: { initial: { opacity: 0, y: 4 }, animate: { opacity: 1, y: 0 } },
    bottom: { initial: { opacity: 0, y: -4 }, animate: { opacity: 1, y: 0 } },
    left: { initial: { opacity: 0, x: 4 }, animate: { opacity: 1, x: 0 } },
    right: { initial: { opacity: 0, x: -4 }, animate: { opacity: 1, x: 0 } },
  };

  return (
    <div className="relative inline-flex items-center">
      <button
        ref={triggerRef}
        type="button"
        className={cn(
          'inline-flex items-center justify-center rounded-full',
          'text-gray-400 hover:text-gray-300 transition-colors',
          'focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/50'
        )}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onClick={handleClick}
        aria-label="More information"
        data-testid={testId || 'info-tooltip-trigger'}
      >
        <svg
          className={sizeClasses[iconSize]}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
          />
        </svg>
      </button>
      <AnimatePresence>
        {isVisible && (
          <motion.div
            initial={motionVariants[placement].initial}
            animate={motionVariants[placement].animate}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15, ease: [0.4, 0, 0.2, 1] }}
            className={cn(
              'absolute z-50 px-3 py-2 text-sm rounded-lg',
              'bg-gray-800/95 backdrop-blur-sm border border-gray-700/50',
              'text-gray-200 shadow-lg',
              'min-w-[200px] max-w-[300px]',
              placementStyles[placement],
              className
            )}
            role="tooltip"
            data-testid={testId ? `${testId}-content` : 'info-tooltip-content'}
          >
            {content}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
