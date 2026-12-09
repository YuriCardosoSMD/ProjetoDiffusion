import type { ReactNode } from 'react';
import { Toaster } from 'sonner';
import type { SessionUser, SyncStatus } from '@/types';
import { Breadcrumb, type BreadcrumbItem } from './Breadcrumb';
import { TopBar } from './TopBar';

export interface AppShellProps {
  children: ReactNode;
  bare?: boolean;
  user?: SessionUser | null;
  syncStatus?: SyncStatus;
  pendingOpsCount?: number;
  breadcrumbs?: BreadcrumbItem[];
  onLogout?: () => void;
}

export function AppShell({
  children,
  bare = false,
  user,
  syncStatus = 'saved',
  pendingOpsCount = 0,
  breadcrumbs,
  onLogout,
}: AppShellProps) {
  return (
    <div className="min-h-screen flex flex-col bg-[var(--color-bg)] text-slate-900">
      {!bare && (
        <TopBar
          user={user}
          syncStatus={syncStatus}
          pendingOpsCount={pendingOpsCount}
          onLogout={onLogout}
        />
      )}

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 py-6 sm:px-6 sm:py-8">
        {!bare && breadcrumbs && breadcrumbs.length > 0 && <Breadcrumb items={breadcrumbs} />}
        {children}
      </main>

      <footer className="border-t border-[var(--color-border)] bg-[var(--color-surface)]/70 py-4 text-center text-xs text-slate-500">
        Diffusion — Portal de Aulas de Inglês
      </footer>

      <Toaster position="bottom-right" richColors closeButton />
    </div>
  );
}
