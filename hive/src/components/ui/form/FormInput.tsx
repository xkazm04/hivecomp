import { type InputHTMLAttributes, forwardRef } from 'react';
import { cn } from '@/lib/cn';

export interface FormInputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helperText?: string;
}

const inputStyles =
  'w-full bg-comqute-darker border border-comqute-border rounded px-3 py-2 text-sm text-white';

export const FormInput = forwardRef<HTMLInputElement, FormInputProps>(
  ({ label, error, helperText, className, id, ...props }, ref) => {
    const inputId = id || (label ? `form-input-${label.toLowerCase().replace(/\s+/g, '-')}` : undefined);

    return (
      <div>
        {label && (
          <label htmlFor={inputId} className="text-comqute-muted text-xs block mb-1">
            {label}
          </label>
        )}
        <input
          ref={ref}
          id={inputId}
          className={cn(inputStyles, error && 'border-red-500', className)}
          {...props}
        />
        {error && <p className="text-red-400 text-xs mt-1">{error}</p>}
        {helperText && !error && (
          <p className="text-comqute-muted text-xs mt-1">{helperText}</p>
        )}
      </div>
    );
  }
);

FormInput.displayName = 'FormInput';
