import { useEffect, useCallback } from 'react';
import {
  useOpportunityStore,
  formatOpportunityType,
  getPriorityColor,
  getPriorityBgColor,
  formatRate,
} from '@/stores';
import type { OpportunityAlert, OpportunityPriority } from '@/types/opportunity';

interface ToastContentProps {
  alert: OpportunityAlert;
  onDismiss: () => void;
  onAction: () => void;
}

function AlertIcon({ type, className = 'w-5 h-5' }: { type: string; className?: string }) {
  const iconProps = {
    className,
    fill: 'none',
    stroke: 'currentColor',
    viewBox: '0 0 24 24',
  };

  switch (type) {
    case 'demand_spike':
      return (
        <svg {...iconProps}>
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6"
          />
        </svg>
      );
    case 'idle_earning':
      return (
        <svg {...iconProps}>
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M13 10V3L4 14h7v7l9-11h-7z"
          />
        </svg>
      );
    case 'optimal_window':
      return (
        <svg {...iconProps}>
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
          />
        </svg>
      );
    case 'gaming_pause_suggest':
      return (
        <svg {...iconProps}>
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M15 5v2m0 4v2m0 4v2M5 5a2 2 0 00-2 2v3a2 2 0 110 4v3a2 2 0 002 2h14a2 2 0 002-2v-3a2 2 0 110-4V7a2 2 0 00-2-2H5z"
          />
        </svg>
      );
    default:
      return (
        <svg {...iconProps}>
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
          />
        </svg>
      );
  }
}

function getPriorityGradient(priority: OpportunityPriority): string {
  switch (priority) {
    case 'urgent':
      return 'from-red-600/90 to-red-900/90';
    case 'high':
      return 'from-orange-600/90 to-orange-900/90';
    case 'medium':
      return 'from-yellow-600/90 to-yellow-900/90';
    case 'low':
      return 'from-blue-600/90 to-blue-900/90';
    default:
      return 'from-gray-600/90 to-gray-900/90';
  }
}

function ToastContent({ alert, onDismiss, onAction }: ToastContentProps) {
  return (
    <div
      className={`
        relative overflow-hidden rounded-xl shadow-2xl
        bg-gradient-to-br ${getPriorityGradient(alert.priority)}
        border border-white/10 backdrop-blur-lg
        min-w-[320px] max-w-[400px]
      `}
      data-testid="opportunity-toast"
    >
      {/* Animated glow effect for urgent alerts */}
      {alert.priority === 'urgent' && (
        <div className="absolute inset-0 bg-red-500/20 animate-pulse" />
      )}

      <div className="relative p-4">
        {/* Header */}
        <div className="flex items-start gap-3">
          <div className={`p-2 rounded-lg bg-white/10 ${getPriorityColor(alert.priority)}`}>
            <AlertIcon type={alert.type} />
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-white/70">
                {formatOpportunityType(alert.type)}
              </span>
              <span
                className={`
                  px-1.5 py-0.5 rounded text-[9px] font-bold uppercase
                  ${getPriorityBgColor(alert.priority)} ${getPriorityColor(alert.priority)}
                `}
              >
                {alert.priority}
              </span>
            </div>

            <h3 className="text-sm font-semibold text-white leading-tight">{alert.title}</h3>
            <p className="text-xs text-white/70 mt-1 line-clamp-2">{alert.message}</p>
          </div>

          {/* Close button */}
          <button
            onClick={onDismiss}
            className="p-1 rounded-lg hover:bg-white/10 transition-colors"
            data-testid="toast-close-btn"
          >
            <svg
              className="w-4 h-4 text-white/50"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>

        {/* Earnings Badge */}
        {alert.potentialEarningsCents && (
          <div className="flex items-center gap-2 mt-density-sm p-2 rounded-lg bg-white/10">
            <svg
              className="w-4 h-4 text-emerald-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
            <span className="text-sm font-semibold text-emerald-400">
              +{formatRate(alert.potentialEarningsCents)} potential
            </span>
            {alert.rateMultiplier && alert.rateMultiplier > 1 && (
              <span className="text-xs text-white/50">
                ({alert.rateMultiplier.toFixed(1)}x rate)
              </span>
            )}
          </div>
        )}

        {/* Actions */}
        <div className="flex items-center gap-2 mt-density-sm">
          {alert.actionLabel && (
            <button
              onClick={onAction}
              className="flex-1 px-4 py-2 text-sm font-medium bg-white/20 hover:bg-white/30 text-white rounded-lg transition-colors"
              data-testid="toast-action-btn"
            >
              {alert.actionLabel}
            </button>
          )}
          <button
            onClick={onDismiss}
            className="px-4 py-2 text-sm text-white/70 hover:text-white transition-colors"
            data-testid="toast-dismiss-btn"
          >
            Dismiss
          </button>
        </div>
      </div>

      {/* Progress bar for auto-dismiss */}
      <div className="h-1 bg-white/10">
        <div
          className="h-full bg-white/30 animate-[shrink_5s_linear_forwards]"
          style={{
            animation: `shrink ${alert.priority === 'urgent' ? '10s' : '5s'} linear forwards`,
          }}
        />
      </div>

      <style>{`
        @keyframes shrink {
          from { width: 100%; }
          to { width: 0%; }
        }
      `}</style>
    </div>
  );
}

export function OpportunityToast() {
  const { activeToast, hideToast, dismissAlert, actOnAlert } = useOpportunityStore();

  const handleDismiss = useCallback(() => {
    if (activeToast?.alert) {
      dismissAlert(activeToast.alert.id);
    }
    hideToast();
  }, [activeToast, dismissAlert, hideToast]);

  const handleAction = useCallback(async () => {
    if (activeToast?.alert) {
      await actOnAlert(activeToast.alert.id);
    }
    hideToast();
  }, [activeToast, actOnAlert, hideToast]);

  // Listen for keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!activeToast?.isVisible) return;

      if (e.key === 'Escape') {
        handleDismiss();
      } else if (e.key === 'Enter' && activeToast.alert.actionLabel) {
        handleAction();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeToast, handleDismiss, handleAction]);

  if (!activeToast?.isVisible || !activeToast.alert) {
    return null;
  }

  // Position classes based on toast position
  const positionClasses = {
    'top-right': 'top-4 right-4',
    'top-left': 'top-4 left-4',
    'bottom-right': 'bottom-4 right-4',
    'bottom-left': 'bottom-4 left-4',
  };

  return (
    <div
      className={`
        fixed z-[100] ${positionClasses[activeToast.position]}
        animate-in slide-in-from-right-5 fade-in duration-300
      `}
      role="alert"
      aria-live="assertive"
      data-testid="opportunity-toast-container"
    >
      <ToastContent alert={activeToast.alert} onDismiss={handleDismiss} onAction={handleAction} />
    </div>
  );
}

// Add the animation styles to your CSS
// @keyframes slide-in-from-right-5 {
//   from { transform: translateX(1.25rem); opacity: 0; }
//   to { transform: translateX(0); opacity: 1; }
// }
