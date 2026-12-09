import { useId, type InputHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helperText?: string;
}

export function Input({
  label,
  error,
  helperText,
  id,
  className,
  ...props
}: InputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const descId = error ? `${inputId}-error` : helperText ? `${inputId}-help` : undefined;

  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={inputId} className="text-sm font-semibold text-slate-800">
          {label}
        </label>
      )}
      <input
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={descId}
        className={cn(
          'h-10 w-full rounded-lg border bg-[var(--color-surface)] px-3 text-sm text-slate-900 placeholder:text-slate-400',
          'transition-colors focus:outline-none focus:ring-3',
          error
            ? 'border-[var(--color-bad)] focus:border-[var(--color-bad)] focus:ring-red-200'
            : 'border-slate-300 focus:border-[var(--color-accent)] focus:ring-blue-100',
          'disabled:bg-[var(--color-surface-alt)] disabled:text-slate-500 disabled:cursor-not-allowed',
          className,
        )}
        {...props}
      />
      {error && (
        <p id={`${inputId}-error`} className="text-xs font-medium text-[var(--color-bad)]">
          {error}
        </p>
      )}
      {!error && helperText && (
        <p id={`${inputId}-help`} className="text-xs text-slate-500">
          {helperText}
        </p>
      )}
    </div>
  );
}
