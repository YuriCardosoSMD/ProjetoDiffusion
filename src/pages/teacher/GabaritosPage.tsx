import { useState } from 'react';
import { AppShell } from '@/components/layout';
import { ContentRenderer } from '@/components/lesson/ContentRenderer';
import { TeacherPageHeader } from '@/components/teacher/TeacherPageHeader';
import { Card, CardContent, CardHeader } from '@/components/ui';
import { useApp } from '@/contexts/AppContext';
import gabaritosJson from '@/data/gabaritos.json';
import { cn } from '@/lib/cn';
import type { GabaritoData } from '@/types';

const gabaritos = gabaritosJson as GabaritoData;

const UNIT_FILTERS = [
  { key: 'all', label: 'Todas' },
  { key: '1', label: 'Unidade 1' },
  { key: '2', label: 'Unidade 2' },
  { key: '3', label: 'Unidade 3' },
  { key: '4', label: 'Unidade 4' },
  { key: '5', label: 'Unidade 5' },
  { key: '6', label: 'Unidade 6' },
];

export function GabaritosPage() {
  const { session, syncStatus, pendingOpsCount, logout } = useApp();
  const [unitFilter, setUnitFilter] = useState('all');

  const sections = gabaritos.sections.filter((sec) => {
    if (unitFilter === 'all') return true;
    return new RegExp(`ref-${unitFilter}[a-c]|Unidade\\s+${unitFilter}\\b`, 'i').test(
      `${sec.id} ${sec.title}`,
    );
  });

  return (
    <AppShell
      user={session}
      syncStatus={syncStatus}
      pendingOpsCount={pendingOpsCount}
      breadcrumbs={[
        { label: 'Painel do Professor', to: '/professor' },
        { label: 'Gabarito do Professor' },
      ]}
      onLogout={() => void logout()}
    >
      <div className="flex flex-col gap-6">
        <TeacherPageHeader
          title={gabaritos.title || 'Gabarito do Professor'}
          backTo="/professor"
          backLabel="Voltar ao painel"
        />

        {gabaritos.intro.length > 0 && (
          <div className="text-sm text-slate-600">
            <ContentRenderer nodes={gabaritos.intro} scopeId="gabaritos-intro" />
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="Filtrar gabaritos por unidade">
          {UNIT_FILTERS.map((f) => {
            const active = unitFilter === f.key;
            return (
              <button
                key={f.key}
                type="button"
                aria-pressed={active}
                onClick={() => setUnitFilter(f.key)}
                className={cn(
                  'rounded-full border px-3 py-1 text-xs font-semibold transition-colors cursor-pointer',
                  active
                    ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-white'
                    : 'border-[var(--color-border-hover)] bg-white text-slate-700 hover:bg-slate-50',
                )}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-4">
          {sections.map((sec) => (
            <Card key={sec.id || sec.title}>
              <CardHeader className="border-b border-[var(--color-border)] pb-3">
                <h2 className="text-base font-bold text-[var(--color-primary)]">{sec.title}</h2>
              </CardHeader>
              <CardContent className="pt-4 text-sm text-slate-700 space-y-2">
                <ContentRenderer nodes={sec.content} scopeId={`gab-${sec.id}`} />
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
