import { useEffect, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/cn';

export interface ToastOrigin {
  x: number;
  y: number;
}

export interface ToastProps {
  id: string;
  message: string;
  variant?: 'success' | 'error' | 'warning' | 'info';
  duration?: number;
  undoAction?: () => void;
  undoLabel?: string;
  onDismiss: (id: string) => void;
  origin?: ToastOrigin;
  containerPosition?: 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left' | 'bottom-center';
}

export function Toast({
  id,
  message,
  variant = 'info',
  duration = 5000,
  undoAction,
  undoLabel = 'Undo',
  onDismiss,
  origin,
  containerPosition = 'bottom-right',
}: ToastProps) {
  const [progress, setProgress] = useState(100);
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    if (isPaused) return;

    const startTime = Date.now();
    const remainingTime = (progress / 100) * duration;

    const interval = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const newProgress = Math.max(0, ((remainingTime - elapsed) / duration) * 100);
      setProgress(newProgress);

      if (newProgress <= 0) {
        clearInterval(interval);
        onDismiss(id);
      }
    }, 50);

    return () => clearInterval(interval);
  }, [id, duration, onDismiss, isPaused, progress]);

  const handleUndo = useCallback(() => {
    undoAction?.();
    onDismiss(id);
  }, [undoAction, onDismiss, id]);

  const variantStyles = {
    success: 'border-status-earning/50 bg-status-earning/10',
    error: 'border-status-error/50 bg-status-error/10',
    warning: 'border-status-paused/50 bg-status-paused/10',
    info: 'border-comqute-cyan/50 bg-comqute-cyan/10',
  };

  const iconColors = {
    success: 'text-status-earning',
    error: 'text-status-error',
    warning: 'text-status-paused',
    info: 'text-comqute-cyan',
  };

  const progressColors = {
    success: 'bg-status-earning',
    error: 'bg-status-error',
    warning: 'bg-status-paused',
    info: 'bg-comqute-cyan',
  };

  // Calculate origin-aware animation values
  const getOriginAnimation = () => {
    if (!origin) {
      // Default slide-up animation when no origin specified
      return {
        initial: { opacity: 0, y: 50, scale: 0.95, x: 0 },
        animate: { opacity: 1, y: 0, scale: 1, x: 0 },
        exit: { opacity: 0, y: 20, scale: 0.95, x: 0 },
      };
    }

    // Calculate the relative position from the toast container position
    // The container is at fixed positions (e.g., bottom-right: bottom-4 right-4)
    // We need to compute how far the origin is from where the toast will appear
    const containerOffset = {
      'top-right': { baseX: window.innerWidth - 16 - 384, baseY: 16 }, // right-4, max-w-sm (384px)
      'top-left': { baseX: 16, baseY: 16 },
      'bottom-right': { baseX: window.innerWidth - 16 - 384, baseY: window.innerHeight - 16 },
      'bottom-left': { baseX: 16, baseY: window.innerHeight - 16 },
      'bottom-center': { baseX: window.innerWidth / 2 - 192, baseY: window.innerHeight - 16 },
    };

    const container = containerOffset[containerPosition];

    // Calculate offset from container position to origin point
    const offsetX = origin.x - container.baseX - 192; // Center of toast (half of max-w-sm)
    const offsetY = origin.y - container.baseY;

    // Clamp the values to prevent extreme animations
    const clampedX = Math.max(-200, Math.min(200, offsetX));
    const clampedY = Math.max(-200, Math.min(200, offsetY));

    return {
      initial: { opacity: 0, x: clampedX, y: clampedY, scale: 0.8 },
      animate: { opacity: 1, x: 0, y: 0, scale: 1 },
      exit: { opacity: 0, y: 20, scale: 0.95, x: 0 },
    };
  };

  const originAnimation = getOriginAnimation();

  return (
    <motion.div
      initial={originAnimation.initial}
      animate={originAnimation.animate}
      exit={originAnimation.exit}
      transition={{
        duration: origin ? 0.35 : 0.2,
        ease: [0.4, 0, 0.2, 1],
        scale: { duration: origin ? 0.3 : 0.2 },
      }}
      className={cn('relative overflow-hidden rounded-lg glass-tooltip', variantStyles[variant])}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      role="alert"
      aria-live="polite"
      data-testid={`toast-${id}`}
    >
      <div className="flex items-center gap-3 p-4">
        {/* Icon */}
        <div className={cn('flex-shrink-0', iconColors[variant])}>
          {variant === 'success' && (
            <svg
              viewBox="0 0 24 24"
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          )}
          {variant === 'error' && (
            <svg
              viewBox="0 0 24 24"
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          )}
          {variant === 'warning' && (
            <svg
              viewBox="0 0 24 24"
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          )}
          {variant === 'info' && (
            <svg
              viewBox="0 0 24 24"
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          )}
        </div>

        {/* Message */}
        <p className="flex-1 text-sm text-white">{message}</p>

        {/* Undo Button */}
        {undoAction && (
          <button
            onClick={handleUndo}
            className="flex-shrink-0 px-3 py-1 text-sm font-medium text-comqute-cyan hover:text-comqute-cyan-dark hover:bg-comqute-cyan/10 rounded transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-comqute-cyan"
            data-testid={`toast-undo-${id}-btn`}
          >
            {undoLabel}
          </button>
        )}

        {/* Dismiss Button */}
        <button
          onClick={() => onDismiss(id)}
          className="flex-shrink-0 p-1 text-comqute-muted hover:text-white rounded transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-comqute-border"
          aria-label="Dismiss notification"
          data-testid={`toast-dismiss-${id}-btn`}
        >
          <svg
            viewBox="0 0 24 24"
            className="w-4 h-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {/* Progress bar */}
      <div className="absolute bottom-0 left-0 right-0 h-1 bg-comqute-border/30">
        <motion.div
          className={cn('h-full', progressColors[variant])}
          initial={{ width: '100%' }}
          animate={{ width: `${progress}%` }}
          transition={{ duration: 0.05, ease: 'linear' }}
        />
      </div>
    </motion.div>
  );
}

export interface ToastItem {
  id: string;
  message: string;
  variant?: 'success' | 'error' | 'warning' | 'info';
  duration?: number;
  undoAction?: () => void;
  undoLabel?: string;
  origin?: ToastOrigin;
}

export interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
  position?: 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left' | 'bottom-center';
}

export function ToastContainer({
  toasts,
  onDismiss,
  position = 'bottom-right',
}: ToastContainerProps) {
  const positionStyles = {
    'top-right': 'top-4 right-4',
    'top-left': 'top-4 left-4',
    'bottom-right': 'bottom-4 right-4',
    'bottom-left': 'bottom-4 left-4',
    'bottom-center': 'bottom-4 left-1/2 -translate-x-1/2',
  };

  return (
    <div
      className={cn('fixed z-50 flex flex-col gap-2 w-full max-w-sm', positionStyles[position])}
      data-testid="toast-container"
    >
      <AnimatePresence mode="popLayout">
        {toasts.map((toast) => (
          <Toast key={toast.id} {...toast} onDismiss={onDismiss} containerPosition={position} />
        ))}
      </AnimatePresence>
    </div>
  );
}
