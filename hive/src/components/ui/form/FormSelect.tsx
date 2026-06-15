import { type SelectHTMLAttributes, forwardRef } from 'react';
import { cn } from '@/lib/cn';

export interface FormSelectOption {
  value: string;
  label: string;
}

export interface FormSelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  options: FormSelectOption[];
  placeholder?: string;
}

const selectStyles =
  'w-full bg-comqute-darker border border-comqute-border rounded px-3 py-2 text-sm text-white';

export const FormSelect = forwardRef<HTMLSelectElement, FormSelectProps>(
  ({ label, options, placeholder, className, id, ...props }, ref) => {
    const selectId = id || (label ? `form-select-${label.toLowerCase().replace(/\s+/g, '-')}` : undefined);

    return (
      <div>
        {label && (
          <label htmlFor={selectId} className="text-comqute-muted text-xs block mb-1">
            {label}
          </label>
        )}
        <select
          ref={ref}
          id={selectId}
          className={cn(selectStyles, className)}
          {...props}
        >
          {placeholder && <option value="">{placeholder}</option>}
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
    );
  }
);

FormSelect.displayName = 'FormSelect';
