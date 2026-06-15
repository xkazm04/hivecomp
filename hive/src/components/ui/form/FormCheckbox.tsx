import { type InputHTMLAttributes, forwardRef } from 'react';
import { cn } from '@/lib/cn';

export interface FormCheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: string;
}

export const FormCheckbox = forwardRef<HTMLInputElement, FormCheckboxProps>(
  ({ label, className, id, ...props }, ref) => {
    const checkboxId = id || `form-checkbox-${label.toLowerCase().replace(/\s+/g, '-')}`;

    return (
      <label
        htmlFor={checkboxId}
        className={cn('flex items-center gap-2 text-sm text-comqute-text cursor-pointer', className)}
      >
        <input
          ref={ref}
          id={checkboxId}
          type="checkbox"
          className="rounded"
          {...props}
        />
        {label}
      </label>
    );
  }
);

FormCheckbox.displayName = 'FormCheckbox';
