import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui';
import { useApp } from '@/contexts/AppContext';

export interface TeacherPageHeaderProps {
  title: string;
  subtitle?: string;
  backTo?: string;
  backLabel?: string;
}

export function TeacherPageHeader({
  title,
  subtitle,
  backTo,
  backLabel,
}: TeacherPageHeaderProps) {
  const { refreshTeacherData } = useApp();
  const [busy, setBusy] = useState(false);

  const handleRefresh = async () => {
    setBusy(true);
    try {
      await refreshTeacherData(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <header className="flex flex-col gap-2">
      {backTo && backLabel && (
        <div>
          <Link
            to={backTo}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--color-accent)] hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {backLabel}
          </Link>
        </div>
      )}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 tabIndex={-1} className="text-2xl font-bold text-[var(--color-primary)] sm:text-3xl">
            {title}
          </h1>
          {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
        </div>

        <Button
          type="button"
          variant="secondary"
          size="sm"
          loading={busy}
          onClick={() => void handleRefresh()}
        >
          {!busy && <RefreshCw className="h-4 w-4" aria-hidden="true" />}
          <span>{busy ? 'Atualizando…' : 'Atualizar'}</span>
        </Button>
      </div>
    </header>
  );
}
