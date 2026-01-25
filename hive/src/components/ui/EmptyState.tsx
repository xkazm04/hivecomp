import { cn } from '@/lib/cn';
import { Button } from './Button';

export type EmptyStateVariant = 'activity' | 'earnings' | 'models' | 'generic';

interface EmptyStateProps {
  variant?: EmptyStateVariant;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}

/**
 * Cyberpunk-styled activity/pulse illustration
 * Represents no activity with dormant network nodes
 */
function ActivityIllustration() {
  return (
    <svg
      viewBox="0 0 120 80"
      className="w-32 h-24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="activityGradient" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.3" />
          <stop offset="100%" stopColor="#e879f9" stopOpacity="0.3" />
        </linearGradient>
        <linearGradient id="lineGradient" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.5" />
          <stop offset="50%" stopColor="#e879f9" stopOpacity="0.3" />
          <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.1" />
        </linearGradient>
      </defs>

      {/* Background grid lines */}
      <path
        d="M10 70 L110 70"
        stroke="url(#lineGradient)"
        strokeWidth="1"
        strokeDasharray="4 4"
        opacity="0.3"
      />
      <path
        d="M10 50 L110 50"
        stroke="url(#lineGradient)"
        strokeWidth="1"
        strokeDasharray="4 4"
        opacity="0.2"
      />
      <path
        d="M10 30 L110 30"
        stroke="url(#lineGradient)"
        strokeWidth="1"
        strokeDasharray="4 4"
        opacity="0.1"
      />

      {/* Flat line representing no activity */}
      <path
        d="M10 50 L30 50 L35 50 L45 50 L55 50 L65 50 L75 50 L85 50 L95 50 L110 50"
        stroke="#22d3ee"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.4"
      />

      {/* Dormant nodes */}
      <circle cx="30" cy="50" r="4" fill="url(#activityGradient)" opacity="0.5" />
      <circle cx="60" cy="50" r="4" fill="url(#activityGradient)" opacity="0.5" />
      <circle cx="90" cy="50" r="4" fill="url(#activityGradient)" opacity="0.5" />

      {/* Pulse rings (faded) */}
      <circle cx="60" cy="50" r="12" stroke="#22d3ee" strokeWidth="1" fill="none" opacity="0.2" />
      <circle cx="60" cy="50" r="20" stroke="#e879f9" strokeWidth="1" fill="none" opacity="0.1" />
    </svg>
  );
}

/**
 * Cyberpunk-styled earnings/coin illustration
 * Represents empty earnings with dormant crypto symbols
 */
function EarningsIllustration() {
  return (
    <svg
      viewBox="0 0 120 80"
      className="w-32 h-24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="coinGradient" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.4" />
          <stop offset="100%" stopColor="#e879f9" stopOpacity="0.4" />
        </linearGradient>
        <linearGradient id="chartGradient" x1="0%" y1="100%" x2="0%" y2="0%">
          <stop offset="0%" stopColor="#22d3ee" stopOpacity="0" />
          <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.2" />
        </linearGradient>
      </defs>

      {/* Empty chart area */}
      <path d="M15 65 L15 20 L105 20 L105 65 L15 65" stroke="#2a3142" strokeWidth="1" fill="none" />

      {/* Chart baseline */}
      <path d="M15 65 L105 65" stroke="#22d3ee" strokeWidth="1" opacity="0.3" />

      {/* Zero line indicator */}
      <path
        d="M20 55 L100 55"
        stroke="#22d3ee"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.3"
        strokeDasharray="6 4"
      />

      {/* Dormant coin stack */}
      <ellipse cx="60" cy="40" rx="18" ry="6" fill="url(#coinGradient)" opacity="0.3" />
      <ellipse cx="60" cy="35" rx="18" ry="6" fill="url(#coinGradient)" opacity="0.25" />
      <ellipse cx="60" cy="30" rx="18" ry="6" fill="url(#coinGradient)" opacity="0.2" />

      {/* Dollar sign */}
      <text
        x="60"
        y="42"
        textAnchor="middle"
        fontSize="14"
        fontWeight="bold"
        fill="#22d3ee"
        opacity="0.4"
      >
        $
      </text>

      {/* Decorative lines */}
      <path d="M25 50 L35 50" stroke="#e879f9" strokeWidth="1" opacity="0.3" />
      <path d="M85 50 L95 50" stroke="#e879f9" strokeWidth="1" opacity="0.3" />
    </svg>
  );
}

/**
 * Cyberpunk-styled models/cube illustration
 * Represents no models with dormant AI cube
 */
function ModelsIllustration() {
  return (
    <svg
      viewBox="0 0 120 80"
      className="w-32 h-24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="cubeGradient1" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.3" />
          <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.1" />
        </linearGradient>
        <linearGradient id="cubeGradient2" x1="100%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#e879f9" stopOpacity="0.3" />
          <stop offset="100%" stopColor="#e879f9" stopOpacity="0.1" />
        </linearGradient>
        <linearGradient id="cubeGradient3" x1="50%" y1="0%" x2="50%" y2="100%">
          <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.2" />
          <stop offset="100%" stopColor="#e879f9" stopOpacity="0.2" />
        </linearGradient>
      </defs>

      {/* 3D Cube - Top face */}
      <polygon
        points="60,15 85,28 60,41 35,28"
        fill="url(#cubeGradient3)"
        stroke="#22d3ee"
        strokeWidth="1"
        opacity="0.5"
      />

      {/* 3D Cube - Left face */}
      <polygon
        points="35,28 60,41 60,62 35,49"
        fill="url(#cubeGradient1)"
        stroke="#22d3ee"
        strokeWidth="1"
        opacity="0.4"
      />

      {/* 3D Cube - Right face */}
      <polygon
        points="85,28 60,41 60,62 85,49"
        fill="url(#cubeGradient2)"
        stroke="#e879f9"
        strokeWidth="1"
        opacity="0.4"
      />

      {/* Neural network nodes inside cube */}
      <circle cx="60" cy="35" r="3" fill="#22d3ee" opacity="0.3" />
      <circle cx="50" cy="42" r="2" fill="#e879f9" opacity="0.25" />
      <circle cx="70" cy="42" r="2" fill="#e879f9" opacity="0.25" />
      <circle cx="60" cy="50" r="2" fill="#22d3ee" opacity="0.2" />

      {/* Connection lines */}
      <path d="M60 35 L50 42" stroke="#22d3ee" strokeWidth="0.5" opacity="0.3" />
      <path d="M60 35 L70 42" stroke="#22d3ee" strokeWidth="0.5" opacity="0.3" />
      <path d="M50 42 L60 50" stroke="#e879f9" strokeWidth="0.5" opacity="0.3" />
      <path d="M70 42 L60 50" stroke="#e879f9" strokeWidth="0.5" opacity="0.3" />

      {/* Download arrow (dormant) */}
      <path
        d="M60 68 L60 72 M55 70 L60 75 L65 70"
        stroke="#22d3ee"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.4"
      />
    </svg>
  );
}

/**
 * Generic empty state illustration
 * A simple dormant network node
 */
function GenericIllustration() {
  return (
    <svg
      viewBox="0 0 120 80"
      className="w-32 h-24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="genericGradient" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.4" />
          <stop offset="100%" stopColor="#e879f9" stopOpacity="0.4" />
        </linearGradient>
      </defs>

      {/* Central hexagon */}
      <polygon
        points="60,20 80,32 80,52 60,64 40,52 40,32"
        fill="url(#genericGradient)"
        stroke="#22d3ee"
        strokeWidth="1"
        opacity="0.3"
      />

      {/* Inner hexagon */}
      <polygon
        points="60,30 70,36 70,48 60,54 50,48 50,36"
        fill="none"
        stroke="#e879f9"
        strokeWidth="1"
        opacity="0.3"
      />

      {/* Center dot */}
      <circle cx="60" cy="42" r="4" fill="url(#genericGradient)" opacity="0.5" />

      {/* Radiating lines */}
      <path d="M60 20 L60 10" stroke="#22d3ee" strokeWidth="1" opacity="0.2" />
      <path d="M80 32 L90 26" stroke="#22d3ee" strokeWidth="1" opacity="0.2" />
      <path d="M80 52 L90 58" stroke="#e879f9" strokeWidth="1" opacity="0.2" />
      <path d="M60 64 L60 74" stroke="#e879f9" strokeWidth="1" opacity="0.2" />
      <path d="M40 52 L30 58" stroke="#e879f9" strokeWidth="1" opacity="0.2" />
      <path d="M40 32 L30 26" stroke="#22d3ee" strokeWidth="1" opacity="0.2" />
    </svg>
  );
}

const illustrations: Record<EmptyStateVariant, React.FC> = {
  activity: ActivityIllustration,
  earnings: EarningsIllustration,
  models: ModelsIllustration,
  generic: GenericIllustration,
};

export function EmptyState({
  variant = 'generic',
  title,
  description,
  actionLabel,
  onAction,
  className,
}: EmptyStateProps) {
  const Illustration = illustrations[variant];

  return (
    <div
      className={cn('flex flex-col items-center justify-center text-center py-8 px-4', className)}
      data-testid={`empty-state-${variant}`}
    >
      {/* Illustration */}
      <div className="mb-4 opacity-80">
        <Illustration />
      </div>

      {/* Title */}
      <h3 className="text-sm font-medium text-white mb-1">{title}</h3>

      {/* Description */}
      <p className="text-xs text-comqute-muted max-w-xs mb-4">{description}</p>

      {/* CTA Button */}
      {actionLabel && onAction && (
        <Button
          size="sm"
          onClick={onAction}
          className="bg-gradient-to-r from-comqute-cyan to-comqute-fuchsia hover:from-comqute-cyan-dark hover:to-comqute-fuchsia-dark text-comqute-darker font-semibold"
          data-testid={`empty-state-${variant}-action-btn`}
        >
          {actionLabel}
        </Button>
      )}
    </div>
  );
}

EmptyState.displayName = 'EmptyState';
