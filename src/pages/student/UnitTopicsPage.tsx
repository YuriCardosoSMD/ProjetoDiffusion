import { useEffect } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { AppShell } from '@/components/layout';
import {
  Badge,
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  ProgressBar,
  type BadgeVariant,
} from '@/components/ui';
import { useApp } from '@/contexts/AppContext';
import { LESSONS_META, UNITS_META } from '@/data/units';

export function UnitTopicsPage() {
  const navigate = useNavigate();
  const { unitNum } = useParams<{ unitNum: string }>();
  const parsedNum = Number(unitNum);
  const {
    session,
    syncStatus,
    pendingOpsCount,
    logout,
    refreshSession,
    isUnitAccessible,
    countCompletedInLesson,
  } = useApp();

  useEffect(() => {
    void refreshSession(15000);
  }, [refreshSession]);

  const unitMeta = UNITS_META.find((u) => u.num === parsedNum);
  if (!unitMeta || !isUnitAccessible(parsedNum)) {
    return <Navigate to="/unidades" replace />;
  }

  const lessons = LESSONS_META.filter((l) => l.unitNum === parsedNum);

  return (
    <AppShell
      user={session}
      syncStatus={syncStatus}
      pendingOpsCount={pendingOpsCount}
      breadcrumbs={[
        { label: 'Unidades', to: '/unidades' },
        { label: `Unidade ${unitMeta.num}` },
      ]}
      onLogout={() => void logout()}
    >
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link
              to="/unidades"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--color-accent)] hover:underline"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Voltar às unidades
            </Link>
            <h1 tabIndex={-1} className="mt-2 text-2xl font-bold text-[var(--color-primary)] sm:text-3xl">
              Unidade {unitMeta.num} — {unitMeta.title}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Escolha um assunto para estudar o conteúdo de apoio e realizar as atividades.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {lessons.map((lesson) => {
            const { done, total } = countCompletedInLesson(lesson.code);
            let badgeVariant: BadgeVariant = 'info';
            let badgeLabel = 'Disponível';
            if (total > 0 && done === total) {
              badgeVariant = 'done';
              badgeLabel = 'Concluído';
            } else if (done > 0) {
              badgeVariant = 'progress';
              badgeLabel = 'Em andamento';
            }

            return (
              <Card
                key={lesson.code}
                interactive
                className="flex flex-col justify-between"
                onClick={() => navigate(`/unidade/${unitMeta.num}/${lesson.code}`)}
              >
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Unidade {unitMeta.num} • {lesson.code}
                    </span>
                    <Badge variant={badgeVariant}>{badgeLabel}</Badge>
                  </div>
                  <h2 className="mt-2 text-base font-bold text-[var(--color-primary)]">
                    {lesson.title}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">{lesson.topics}</p>
                </CardHeader>

                <CardContent className="pt-0">
                  <ProgressBar
                    value={done}
                    max={total}
                    label={`${done}/${total} atividades concluídas`}
                    showPercentage
                  />
                </CardContent>

                <CardFooter className="flex items-center justify-between text-xs font-semibold text-[var(--color-accent)]">
                  <span>Abrir assunto {lesson.code}</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </CardFooter>
              </Card>
            );
          })}
        </div>
      </div>
    </AppShell>
  );
}
