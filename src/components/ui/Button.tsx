import type { ButtonHTMLAttributes } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--color-accent)] text-white border border-[var(--color-accent)] hover:bg-blue-700 hover:border-blue-700 shadow-xs',
  secondary:
    'bg-[var(--color-surface)] text-[var(--color-primary)] border border-[var(--color-border-hover)] hover:bg-[var(--color-surface-alt)] shadow-xs',
  ghost:
    'bg-transparent text-[var(--color-primary)] border border-transparent hover:bg-[var(--color-surface-alt)]',
  danger:
    'bg-[var(--color-bad)] text-white border border-[var(--color-bad)] hover:bg-red-800 hover:border-red-800 shadow-xs',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs gap-1.5 rounded-lg',
  md: 'h-10 px-4 text-sm gap-2 rounded-lg',
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  className,
  children,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center font-semibold transition-colors cursor-pointer select-none',
        'active:translate-y-px disabled:opacity-55 disabled:cursor-not-allowed disabled:active:translate-y-0',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      )}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />}
      {children}
    </button>
  );
}
