import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface FilterSidebarProps {
  title?: string;
  children: ReactNode;
  className?: string;
}

export function FilterSidebar({ title = 'Filters', children, className }: FilterSidebarProps) {
  return (
    <div className={cn('bg-comqute-dark rounded-xl p-4 space-y-4', className)}>
      <h3 className="text-white font-semibold mb-3">{title}</h3>
      {children}
    </div>
  );
}
