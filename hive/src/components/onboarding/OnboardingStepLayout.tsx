import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/cn';

export interface OnboardingStepLayoutProps {
  children: ReactNode;
  /** Max width class (default: 'max-w-2xl') */
  maxWidth?: 'max-w-md' | 'max-w-lg' | 'max-w-2xl' | 'max-w-3xl';
  /** Additional classes for the wrapper */
  className?: string;
}

export function OnboardingStepLayout({
  children,
  maxWidth = 'max-w-2xl',
  className,
}: OnboardingStepLayoutProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className={cn(maxWidth, 'mx-auto', className)}
    >
      {children}
    </motion.div>
  );
}
