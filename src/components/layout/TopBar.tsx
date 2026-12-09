import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  LogOut,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import { Badge, Button } from '@/components/ui';
import type { SessionUser, SyncStatus } from '@/types';

export interface TopBarProps {
  user?: SessionUser | null;
  syncStatus?: SyncStatus;
  pendingOpsCount?: number;
  onLogout?: () => void;
}

function SyncBadge({
  status,
  pendingCount = 0,
}: {
  status: SyncStatus;
  pendingCount?: number;
}) {
  if (status === 'idle') return null;

  if (status === 'session_expired') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-bad)] tabular-nums">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Sessão expirada — {pendingCount} alteração(ões) pendente(s)
      </span>
    );
  }
  if (status === 'saving') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 tabular-nums">
        <RefreshCw className="h-3.5 w-3.5 animate-spin text-[var(--color-accent)]" aria-hidden="true" />
        Salvando…
      </span>
    );
  }
  if (status === 'server_error') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-warn)] tabular-nums">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Servidor indisponível{pendingCount ? ` (${pendingCount} pendente(s))` : ''}
      </span>
    );
  }
  if (status === 'offline') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-bad)] tabular-nums">
        <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Sem conexão{pendingCount ? ` — ${pendingCount} pendente(s)` : ''}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-ok)] tabular-nums">
      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      Salvo
    </span>
  );
}

export function TopBar({
  user,
  syncStatus = 'saved',
  pendingOpsCount = 0,
  onLogout,
}: TopBarProps) {
  const isStudent = user?.role !== 'teacher';

  return (
    <header className="border-b border-[var(--color-border)] bg-[var(--color-surface)] shadow-2xs">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <Link
            to={isStudent ? '/unidades' : '/professor'}
            className="inline-flex items-center gap-2 text-xl font-bold text-[var(--color-primary)] no-underline hover:opacity-90"
          >
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--color-primary)] text-white">
              <BookOpen className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>Diffusion</span>
          </Link>

          {user && (
            <Badge
              variant={isStudent ? 'info' : 'neutral'}
              className={!isStudent ? 'bg-indigo-50 text-indigo-900 border-indigo-200' : undefined}
            >
              {isStudent ? 'Área do Aluno' : 'Área do Professor'}
            </Badge>
          )}
        </div>

        {user && (
          <div className="flex items-center gap-3 sm:gap-4">
            <div className="flex flex-col items-end text-right">
              <span className="text-sm font-semibold text-slate-800">
                {user.name}
                {user.code ? (
                  <span className="ml-1.5 text-xs font-normal text-slate-500 tabular-nums">
                    ({user.code})
                  </span>
                ) : null}
              </span>
              <SyncBadge status={syncStatus} pendingCount={pendingOpsCount} />
            </div>

            {onLogout && (
              <Button variant="ghost" size="sm" onClick={onLogout} aria-label="Sair da conta">
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Sair</span>
              </Button>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
