import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  interactive?: boolean;
  locked?: boolean;
}

export function Card({
  interactive = false,
  locked = false,
  className,
  children,
  ...props
}: CardProps) {
  return (
    <div
      className={cn(
        'bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl shadow-xs',
        interactive &&
          !locked &&
          'transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md hover:border-[var(--color-border-hover)] cursor-pointer',
        locked && 'opacity-75 bg-[var(--color-surface-alt)] cursor-not-allowed',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({ className, children, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('px-5 pt-5 pb-3', className)} {...props}>
      {children}
    </div>
  );
}

export function CardContent({ className, children, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('px-5 pb-5', className)} {...props}>
      {children}
    </div>
  );
}

export function CardFooter({ className, children, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'px-5 py-3 border-t border-[var(--color-border)] bg-[var(--color-surface-alt)]/60 rounded-b-xl',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
