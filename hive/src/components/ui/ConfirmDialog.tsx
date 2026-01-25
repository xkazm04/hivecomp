import { useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/cn';
import { Button } from './Button';

export interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  message: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'warning' | 'default';
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  isOpen,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'default',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const confirmButtonRef = useRef<HTMLButtonElement>(null);

  // Handle escape key
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      }
    },
    [onCancel]
  );

  // Focus trap and escape handling
  useEffect(() => {
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
      // Focus cancel button when dialog opens (safer default)
      cancelButtonRef.current?.focus();
      // Prevent body scroll
      document.body.style.overflow = 'hidden';
    }

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [isOpen, handleKeyDown]);

  const iconColors = {
    danger: 'text-status-error',
    warning: 'text-status-paused',
    default: 'text-comqute-cyan',
  };

  const iconBgColors = {
    danger: 'bg-status-error/10',
    warning: 'bg-status-paused/10',
    default: 'bg-comqute-cyan/10',
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 glass-modal-backdrop z-50"
            onClick={onCancel}
            data-testid="confirm-dialog-backdrop"
          />

          {/* Dialog */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ duration: 0.2, ease: [0.4, 0, 0.2, 1] }}
            className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-full max-w-md"
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-dialog-title"
            data-testid="confirm-dialog"
          >
            <div className="glass-modal rounded-xl overflow-hidden">
              {/* Header */}
              <div className="p-6 pb-4">
                <div className="flex items-start gap-4">
                  {/* Icon */}
                  <div
                    className={cn(
                      'w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0',
                      iconBgColors[variant]
                    )}
                  >
                    {variant === 'danger' ? (
                      <svg
                        viewBox="0 0 24 24"
                        className={cn('w-5 h-5', iconColors[variant])}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path d="M12 9v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                    ) : variant === 'warning' ? (
                      <svg
                        viewBox="0 0 24 24"
                        className={cn('w-5 h-5', iconColors[variant])}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                      </svg>
                    ) : (
                      <svg
                        viewBox="0 0 24 24"
                        className={cn('w-5 h-5', iconColors[variant])}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                    )}
                  </div>

                  {/* Title and Message */}
                  <div className="flex-1">
                    <h2 id="confirm-dialog-title" className="text-lg font-semibold text-white mb-2">
                      {title}
                    </h2>
                    <div className="text-sm text-comqute-muted">{message}</div>
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="flex gap-3 px-6 py-4 bg-comqute-darker/50 border-t border-comqute-border">
                <Button
                  ref={cancelButtonRef}
                  variant="secondary"
                  onClick={onCancel}
                  className="flex-1"
                  data-testid="confirm-dialog-cancel-btn"
                >
                  {cancelLabel}
                </Button>
                <Button
                  ref={confirmButtonRef}
                  variant={variant === 'danger' ? 'danger' : 'primary'}
                  onClick={onConfirm}
                  className="flex-1"
                  data-testid="confirm-dialog-confirm-btn"
                >
                  {confirmLabel}
                </Button>
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
