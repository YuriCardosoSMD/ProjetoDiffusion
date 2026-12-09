import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FlaskConical, Lock } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/layout';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  ProgressBar,
  Select,
  type BadgeVariant,
} from '@/components/ui';
import { useApp } from '@/contexts/AppContext';
import { UNITS_META } from '@/data/units';

export function UnitsPage() {
  const navigate = useNavigate();
  const {
    session,
    syncStatus,
    pendingOpsCount,
    logout,
    refreshSession,
    getUnitsStatus,
    devCompletedUnits,
    toggleDevUnit,
    clearDevUnits,
    isDevMode,
  } = useApp();

  const [selectedDevUnit, setSelectedDevUnit] = useState<number>(1);

  useEffect(() => {
    void refreshSession(15000);
  }, [refreshSession]);

  const statuses = getUnitsStatus();
  const simCount = Object.keys(devCompletedUnits).filter((k) => devCompletedUnits[k]).length;
  const isSelectedSim = !!devCompletedUnits[String(selectedDevUnit)];

  return (
    <AppShell
      user={session}
      syncStatus={syncStatus}
      pendingOpsCount={pendingOpsCount}
      breadcrumbs={[{ label: 'Unidades' }]}
      onLogout={() => void logout()}
    >
      <div className="flex flex-col gap-6">
        <header>
          <h1 tabIndex={-1} className="text-2xl font-bold text-[var(--color-primary)] sm:text-3xl">
            Unidades do Curso
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Avance em sequência pelas 6 unidades. Conclua todos os assuntos de uma unidade para liberar a próxima.
          </p>
        </header>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {UNITS_META.map((unit) => {
            const st = statuses.find((s) => s.num === unit.num);
            const isLocked = !st?.accessible;
            const isDone = st?.status === 'done';
            const isProgress = st?.status === 'progress';

            let badgeVariant: BadgeVariant = 'neutral';
            let badgeLabel = 'Bloqueada';
            if (!isLocked) {
              if (isDone) {
                badgeVariant = 'done';
                badgeLabel = 'Concluída';
              } else if (isProgress) {
                badgeVariant = 'progress';
                badgeLabel = 'Em andamento';
              } else {
                badgeVariant = 'info';
                badgeLabel = 'Disponível';
              }
            }

            let footerText = `Disponível para concluir (${unit.lessons[0]} a ${unit.lessons[unit.lessons.length - 1]})`;
            if (isLocked) {
              footerText = `Requer conclusão da Unidade ${unit.num - 1}`;
            } else if (st?.simulatedDone && !st.realDone) {
              footerText = `${st.done}/${st.total} atividades (simulada)`;
            } else if (st && st.done > 0) {
              footerText = `${st.done}/${st.total} atividades concluídas`;
            }

            return (
              <Card
                key={unit.num}
                interactive={!isLocked}
                locked={isLocked}
                className="flex flex-col justify-between"
                onClick={() => {
                  if (!isLocked) navigate(`/unidade/${unit.num}`);
                }}
              >
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Unidade {unit.num}
                    </span>
                    <Badge variant={badgeVariant}>
                      {isLocked && <Lock className="h-3 w-3" aria-hidden="true" />}
                      {badgeLabel}
                    </Badge>
                  </div>
                  <h2 className="mt-2 text-base font-bold text-[var(--color-primary)]">
                    {unit.title}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">{unit.subtitle}</p>
                </CardHeader>

                <CardContent className="pt-0">
                  {!isLocked && st && st.total > 0 && (
                    <ProgressBar
                      value={st.done}
                      max={st.total}
                      label={`${st.done}/${st.total} atividades`}
                      showPercentage
                    />
                  )}
                </CardContent>

                <CardFooter className="text-xs text-slate-600 tabular-nums">
                  {footerText}
                </CardFooter>
              </Card>
            );
          })}
        </div>

        {isDevMode && (
          <section
            aria-label="Controle local de teste de unidades"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-slate-300 bg-[var(--color-surface-alt)] px-4 py-3"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <FlaskConical className="h-4 w-4 text-[var(--color-accent)]" aria-hidden="true" />
              <span>Modo de teste local</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Select
                aria-label="Selecionar unidade para teste"
                value={String(selectedDevUnit)}
                onChange={(e) => setSelectedDevUnit(Number(e.target.value))}
                className="h-8 w-auto min-w-36 text-xs"
              >
                {UNITS_META.map((u) => (
                  <option key={u.num} value={u.num}>
                    Unidade {u.num}
                  </option>
                ))}
              </Select>

              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  toggleDevUnit(selectedDevUnit);
                  toast.info(
                    isSelectedSim
                      ? `Simulação da Unidade ${selectedDevUnit} removida.`
                      : `Unidade ${selectedDevUnit} marcada como concluída (simulada).`,
                  );
                }}
              >
                {isSelectedSim
                  ? `Desconcluir Unidade ${selectedDevUnit}`
                  : `Concluir Unidade ${selectedDevUnit}`}
              </Button>

              {simCount > 0 && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    clearDevUnits();
                    toast.info('Simulações locais limpas.');
                  }}
                >
                  Limpar simulações
                </Button>
              )}
            </div>
          </section>
        )}
      </div>
    </AppShell>
  );
}
