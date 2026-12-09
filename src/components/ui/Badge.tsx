import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

export type BadgeVariant =
  | 'neutral'
  | 'info'
  | 'progress'
  | 'done'
  | 'pending'
  | 'reading'
  | 'writing'
  | 'speaking'
  | 'listening';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  neutral: 'bg-slate-100 text-slate-700 border-slate-200',
  info: 'bg-sky-50 text-sky-700 border-sky-200',
  progress: 'bg-amber-50 text-amber-800 border-amber-200',
  done: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  pending: 'bg-orange-50 text-orange-800 border-orange-200',
  reading: 'bg-blue-50 text-blue-700 border-blue-200',
  writing: 'bg-violet-50 text-violet-700 border-violet-200',
  speaking: 'bg-orange-50 text-orange-800 border-orange-200',
  listening: 'bg-teal-50 text-teal-800 border-teal-200',
};

export function Badge({ variant = 'neutral', className, children, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-semibold rounded-full border leading-5',
        VARIANT_CLASSES[variant],
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}
