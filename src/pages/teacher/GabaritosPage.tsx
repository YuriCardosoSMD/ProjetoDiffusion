import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { AppShell } from '@/components/layout';
import { ContentRenderer } from '@/components/lesson/ContentRenderer';
import { TeacherPageHeader } from '@/components/teacher/TeacherPageHeader';
import { Card, CardContent, CardHeader } from '@/components/ui';
import { useApp } from '@/contexts/useApp';
import { cn } from '@/lib/cn';
import { rpcTeacherGabaritos } from '@/services/supabase';
import type { GabaritoData } from '@/types';

// O gabarito consolidado fica no Supabase (material_professor) e só é
// entregue a uma sessão de professor. Cache em memória, vinculado ao token.
const EMPTY_GABARITOS: GabaritoData = { title: 'Gabarito do Professor', intro: [], sections: [] };
let cachedGabaritos: GabaritoData | null = null;
let cachedForToken = '';

async function loadGabaritos(token: string): Promise<GabaritoData> {
  if (cachedGabaritos && cachedForToken === token) return cachedGabaritos;
  const data = (await rpcTeacherGabaritos(token)) ?? EMPTY_GABARITOS;
  cachedGabaritos = data;
  cachedForToken = token;
  return data;
}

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
  const token = session?.role === 'teacher' ? session.token : '';
  const [gabaritos, setGabaritos] = useState<GabaritoData | null>(
    cachedGabaritos && cachedForToken === token ? cachedGabaritos : null,
  );
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (gabaritos || !token) return;
    let cancelled = false;
    setLoadError(false);
    loadGabaritos(token)
      .then((data) => {
        if (!cancelled) setGabaritos(data);
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [gabaritos, reloadKey, token]);

  const sections = (gabaritos?.sections ?? []).filter((sec) => {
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
          title={gabaritos?.title || 'Gabarito do Professor'}
          backTo="/professor"
          backLabel="Voltar ao painel"
        />

        {!gabaritos && !loadError && (
          <div
            className="flex items-center gap-2.5 py-8 text-sm font-semibold text-slate-600"
            role="status"
            aria-live="polite"
          >
            <Loader2 className="h-5 w-5 animate-spin text-[var(--color-accent)]" aria-hidden="true" />
            <span>Carregando gabarito…</span>
          </div>
        )}

        {loadError && (
          <div className="flex flex-wrap items-center gap-3 text-sm text-red-700" role="alert">
            <span>Não foi possível carregar o gabarito. Verifique a conexão.</span>
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              className="rounded-full border border-red-300 px-3 py-1 text-xs font-semibold hover:bg-red-50 cursor-pointer"
            >
              Tentar de novo
            </button>
          </div>
        )}

        {gabaritos && gabaritos.intro.length > 0 && (
          <div className="text-sm text-slate-600">
            <ContentRenderer nodes={gabaritos.intro} scopeId="gabaritos-intro" />
          </div>
        )}

        {gabaritos && (
          <>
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
        </>
        )}
      </div>
    </AppShell>
  );
}
