import { useId, type TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  showCount?: boolean;
}

export function Textarea({
  label,
  error,
  showCount = false,
  maxLength,
  value,
  defaultValue,
  id,
  className,
  ...props
}: TextareaProps) {
  const autoId = useId();
  const textareaId = id ?? autoId;
  const currentLength =
    typeof value === 'string'
      ? value.length
      : typeof defaultValue === 'string'
        ? defaultValue.length
        : 0;

  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={textareaId} className="text-sm font-semibold text-slate-800">
          {label}
        </label>
      )}
      <textarea
        id={textareaId}
        maxLength={maxLength}
        value={value}
        defaultValue={defaultValue}
        aria-invalid={error ? true : undefined}
        className={cn(
          'min-h-24 w-full rounded-lg border bg-[var(--color-surface)] p-3 text-sm text-slate-900 placeholder:text-slate-400',
          'transition-colors focus:outline-none focus:ring-3 resize-y',
          error
            ? 'border-[var(--color-bad)] focus:border-[var(--color-bad)] focus:ring-red-200'
            : 'border-slate-300 focus:border-[var(--color-accent)] focus:ring-blue-100',
          'disabled:bg-[var(--color-surface-alt)] disabled:text-slate-500 disabled:cursor-not-allowed',
          className,
        )}
        {...props}
      />
      <div className="flex items-center justify-between gap-2">
        {error ? (
          <p className="text-xs font-medium text-[var(--color-bad)]">{error}</p>
        ) : (
          <span />
        )}
        {showCount && (
          <span className="text-xs text-slate-500 tabular-nums">
            {currentLength.toLocaleString('pt-BR')}
            {typeof maxLength === 'number' ? `/${maxLength.toLocaleString('pt-BR')}` : ''}
          </span>
        )}
      </div>
    </div>
  );
}
