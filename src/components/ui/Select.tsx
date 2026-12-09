import { useId, type SelectHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
}

export function Select({ label, error, id, className, children, ...props }: SelectProps) {
  const autoId = useId();
  const selectId = id ?? autoId;

  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={selectId} className="text-sm font-semibold text-slate-800">
          {label}
        </label>
      )}
      <select
        id={selectId}
        aria-invalid={error ? true : undefined}
        className={cn(
          'h-10 w-full rounded-lg border bg-[var(--color-surface)] px-3 text-sm text-slate-900',
          'transition-colors focus:outline-none focus:ring-3',
          error
            ? 'border-[var(--color-bad)] focus:border-[var(--color-bad)] focus:ring-red-200'
            : 'border-slate-300 focus:border-[var(--color-accent)] focus:ring-blue-100',
          'disabled:bg-[var(--color-surface-alt)] disabled:text-slate-500 disabled:cursor-not-allowed',
          className,
        )}
        {...props}
      >
        {children}
      </select>
      {error && <p className="text-xs font-medium text-[var(--color-bad)]">{error}</p>}
    </div>
  );
}
