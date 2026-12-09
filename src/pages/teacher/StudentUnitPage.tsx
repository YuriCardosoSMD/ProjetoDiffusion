import { useEffect } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { AppShell } from '@/components/layout';
import { TeacherPageHeader } from '@/components/teacher/TeacherPageHeader';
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
import {
  getStudentProgress,
  getStudentUnitsStatus,
  useGradingIndex,
} from '@/services/teacherProgress';

export function StudentUnitPage() {
  const navigate = useNavigate();
  const { code = '', unitNum = '' } = useParams<{ code: string; unitNum: string }>();
  const parsedUnit = Number(unitNum);

  const {
    session,
    students,
    states,
    syncStatus,
    pendingOpsCount,
    logout,
    refreshTeacherData,
  } = useApp();
  const { gradingIndex } = useGradingIndex();

  useEffect(() => {
    void refreshTeacherData(false);
  }, [refreshTeacherData]);

  const student = students[code];
  if (!student || (session?.email && student.teacher && student.teacher !== session.email)) {
    return <Navigate to="/professor/alunos" replace />;
  }

  const unitMeta = UNITS_META.find((u) => u.num === parsedUnit);
  const unitStatuses = getStudentUnitsStatus(student.code, states);
  const unitStatus = unitStatuses.find((u) => u.num === parsedUnit);

  if (!unitMeta || !unitStatus?.accessible) {
    return <Navigate to={`/professor/aluno/${student.code}`} replace />;
  }

  const p = getStudentProgress(student.code, states, gradingIndex);
  const lessons = LESSONS_META.filter((l) => l.unitNum === parsedUnit);

  return (
    <AppShell
      user={session}
      syncStatus={syncStatus}
      pendingOpsCount={pendingOpsCount}
      breadcrumbs={[
        { label: 'Painel do Professor', to: '/professor' },
        { label: 'Meus alunos', to: '/professor/alunos' },
        { label: student.name, to: `/professor/aluno/${student.code}` },
        { label: `Unidade ${parsedUnit}` },
      ]}
      onLogout={() => void logout()}
    >
      <div className="flex flex-col gap-6">
        <TeacherPageHeader
          title={`${student.name} — Unidade ${parsedUnit}`}
          subtitle={unitMeta.title}
          backTo={`/professor/aluno/${student.code}`}
          backLabel={`Voltar para ${student.name}`}
        />

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {lessons.map((lesson) => {
            const ls = p.lessons[lesson.code];
            const done = ls?.done ?? 0;
            const total = ls?.total ?? 0;
            const pending = ls?.pending ?? 0;
            const avg =
              ls && ls.gradedTotal > 0
                ? `${Math.round((ls.gradedSum / ls.gradedTotal) * 100)}%`
                : '—';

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
                onClick={() => navigate(`/professor/aluno/${student.code}/licao/${lesson.code}`)}
                className="flex flex-col justify-between"
              >
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Assunto {lesson.code}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {pending > 0 && <Badge variant="pending">{pending} a corrigir</Badge>}
                      <Badge variant={badgeVariant}>{badgeLabel}</Badge>
                    </div>
                  </div>
                  <h2 className="mt-2 text-base font-bold text-[var(--color-primary)]">
                    {lesson.title}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">{lesson.topics}</p>
                </CardHeader>

                <CardContent className="pt-0 space-y-2">
                  <ProgressBar
                    value={done}
                    max={total}
                    label={`${done}/${total} atividades`}
                    showPercentage
                  />
                  <div className="text-xs text-slate-600 tabular-nums">
                    Média (avaliadas): <strong>{avg}</strong>
                  </div>
                </CardContent>

                <CardFooter className="flex items-center justify-between text-xs font-semibold text-[var(--color-accent)]">
                  <span>Ver atividades e corrigir</span>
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
