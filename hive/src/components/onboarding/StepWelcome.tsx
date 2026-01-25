import { motion } from 'framer-motion';
import { Button } from '@/components/ui/Button';
import { useOnboardingStore } from '@/stores';

// GPU decoration from the user selection
function GpuDecoration() {
  return (
    <div className="relative w-24 h-24 mb-6">
      {/* Outer rotating ring */}
      <motion.div
        className="absolute inset-0"
        animate={{ rotate: -360 }}
        transition={{ duration: 25, repeat: Infinity, ease: 'linear' }}
      >
        <svg viewBox="0 0 64 64" className="w-full h-full">
          <circle
            cx="32"
            cy="32"
            r="28"
            fill="none"
            stroke="rgba(232, 121, 249, 0.2)"
            strokeWidth="1"
            strokeDasharray="6 6"
          />
        </svg>
      </motion.div>

      {/* Inner pulsing glow */}
      <motion.div
        className="absolute inset-4 rounded-full"
        style={{
          background: 'radial-gradient(circle, rgba(232, 121, 249, 0.15) 0%, transparent 70%)',
        }}
        animate={{ scale: [1, 1.2, 1], opacity: [0.5, 0.8, 0.5] }}
        transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
      />

      {/* GPU chip icon */}
      <svg viewBox="0 0 64 64" className="absolute inset-0 w-full h-full">
        <motion.rect
          x="18"
          y="18"
          width="28"
          height="28"
          rx="4"
          fill="none"
          stroke="rgba(232, 121, 249, 0.9)"
          strokeWidth="2"
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ duration: 0.5, delay: 0.3 }}
        />
        <motion.line
          x1="32"
          y1="18"
          x2="32"
          y2="46"
          stroke="rgba(232, 121, 249, 0.4)"
          strokeWidth="1"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.4, delay: 0.6 }}
        />
        <motion.line
          x1="18"
          y1="32"
          x2="46"
          y2="32"
          stroke="rgba(232, 121, 249, 0.4)"
          strokeWidth="1"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.4, delay: 0.7 }}
        />
      </svg>
    </div>
  );
}

export function StepWelcome() {
  const nextStep = useOnboardingStore((s) => s.nextStep);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="text-center max-w-md mx-auto"
    >
      {/* Logo/Icon */}
      <div className="flex justify-center">
        <GpuDecoration />
      </div>

      {/* Title */}
      <h1 className="text-4xl font-bold text-gradient mb-4">Comqute Worker</h1>

      {/* Subtitle */}
      <p className="text-xl text-comqute-fuchsia mb-6">Turn your GPU into passive income</p>

      {/* Description */}
      <p className="text-comqute-muted mb-8 leading-relaxed">
        Your graphics card can generate AI images for developers while you're not using it. No
        crypto, no complexity — just earnings.
      </p>

      {/* CTA Button */}
      <Button size="lg" onClick={nextStep} className="w-full max-w-xs btn-fuchsia">
        Get Started
      </Button>

      {/* Setup time hint */}
      <p className="text-sm text-comqute-muted mt-4">Setup takes about 2 minutes</p>
    </motion.div>
  );
}
