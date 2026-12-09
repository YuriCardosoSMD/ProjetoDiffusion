import { useEffect, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Loader2, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/layout';
import { ActivityReviewCard } from '@/components/teacher/ActivityReviewCard';
import { TeacherPageHeader } from '@/components/teacher/TeacherPageHeader';
import { Button, Card } from '@/components/ui';
import { useApp, useDialog } from '@/contexts/AppContext';
import { LESSON_ORDER, loadLesson } from '@/data/lessons';
import { LESSONS_META } from '@/data/units';
import { cn } from '@/lib/cn';
import { friendlyDbError } from '@/services/supabase';
import { getStudentProgress, useGradingIndex } from '@/services/teacherProgress';
import type { LessonCode, LessonData, Skill } from '@/types';

type TeacherFilter = 'all' | Skill | 'pending';

const FILTERS: Array<{ key: TeacherFilter; label: string }> = [
  { key: 'all', label: 'Todas' },
  { key: 'reading', label: 'Reading' },
  { key: 'writing', label: 'Writing' },
  { key: 'speaking', label: 'Speaking' },
  { key: 'listening', label: 'Listening' },
  { key: 'pending', label: 'A corrigir' },
];

export function StudentLessonPage() {
  const { code = '', lessonCode = '' } = useParams<{ code: string; lessonCode: string }>();
  const [searchParams] = useSearchParams();
  const focusId = searchParams.get('focus') ?? '';

  const upperLesson = lessonCode.toUpperCase() as LessonCode;
  const parsedUnit = parseInt(upperLesson, 10);
  const validLesson = LESSON_ORDER.includes(upperLesson);

  const {
    session,
    students,
    states,
    syncStatus,
    pendingOpsCount,
    logout,
    refreshTeacherData,
    resetStudentLesson,
  } = useApp();
  const { alert, confirm } = useDialog();
  const { gradingIndex } = useGradingIndex();

  const [lessonData, setLessonData] = useState<LessonData | null>(null);
  const [filter, setFilter] = useState<TeacherFilter>('all');
  const [resetBusy, setResetBusy] = useState(false);

  useEffect(() => {
    void refreshTeacherData(false);
  }, [refreshTeacherData]);

  useEffect(() => {
    if (!validLesson) return;
    let cancelled = false;
    setLessonData(null);
    setFilter('all');
    void loadLesson(upperLesson).then((d) => {
      if (!cancelled) setLessonData(d);
    });
    return () => {
      cancelled = true;
    };
  }, [upperLesson, validLesson]);

  const student = students[code];
  if (!student || (session?.email && student.teacher && student.teacher !== session.email)) {
    return <Navigate to="/professor/alunos" replace />;
  }
  if (!validLesson) {
    return <Navigate to={`/professor/aluno/${student.code}`} replace />;
  }

  const p = getStudentProgress(student.code, states, gradingIndex);
  const ls = p.lessons[upperLesson];
  const lessonMeta = LESSONS_META.find((l) => l.code === upperLesson);

  const unitLessons = LESSON_ORDER.filter((c) => parseInt(c, 10) === parsedUnit);
  const idxInUnit = unitLessons.indexOf(upperLesson);
  const prevLesson = idxInUnit > 0 ? unitLessons[idxInUnit - 1] : null;
  const nextLesson = idxInUnit >= 0 && idxInUnit + 1 < unitLessons.length ? unitLessons[idxInUnit + 1] : null;

  const avgLabel =
    ls && ls.gradedTotal > 0 ? `${Math.round((ls.gradedSum / ls.gradedTotal) * 100)}%` : '—';

  const filteredItems = (ls?.items ?? []).filter((item) => {
    if (filter === 'pending') return item.pending;
    if (filter === 'all') return true;
    return item.skill === filter;
  });

  const handleResetLesson = async () => {
    const ok = await confirm(
      `Reiniciar o assunto ${upperLesson} de ${student.name}? Todas as respostas e notas atuais deste assunto serão arquivadas no histórico e o aluno poderá responder novamente.`,
      'Reiniciar assunto',
      true,
    );
    if (!ok) return;

    setResetBusy(true);
    try {
      await resetStudentLesson(student.code, upperLesson);
      setFilter('all');
      toast.success(`Assunto ${upperLesson} reiniciado para ${student.name}.`);
      await alert(
        `Assunto ${upperLesson} reiniciado para ${student.name}. As respostas anteriores foram arquivadas no histórico.`,
        'Assunto reiniciado',
      );
    } catch (err) {
      await alert(
        `Não foi possível reiniciar o assunto. ${friendlyDbError(err)}`,
        'Erro',
      );
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <AppShell
      user={session}
      syncStatus={syncStatus}
      pendingOpsCount={pendingOpsCount}
      breadcrumbs={[
        { label: 'Painel do Professor', to: '/professor' },
        { label: 'Meus alunos', to: '/professor/alunos' },
        { label: student.name, to: `/professor/aluno/${student.code}` },
        { label: `Unidade ${parsedUnit}`, to: `/professor/aluno/${student.code}/unidade/${parsedUnit}` },
        { label: upperLesson },
      ]}
      onLogout={() => void logout()}
    >
      <div className="flex flex-col gap-6">
        <TeacherPageHeader
          title={`${student.name} — Assunto ${upperLesson}`}
          subtitle={lessonMeta ? `${lessonMeta.title} • ${lessonMeta.topics}` : undefined}
          backTo={`/professor/aluno/${student.code}/unidade/${parsedUnit}`}
          backLabel={`Voltar aos assuntos da Unidade ${parsedUnit}`}
        />

        {/* 3 Stat Cards */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Card className="p-4">
            <div className="text-xs font-semibold text-slate-500">Concluídas</div>
            <div className="mt-1 text-base font-bold text-[var(--color-primary)] tabular-nums">
              {ls?.done ?? 0} de {ls?.total ?? 0}
            </div>
          </Card>

          <Card className="p-4">
            <div className="text-xs font-semibold text-slate-500">Média (avaliadas)</div>
            <div className="mt-1 text-base font-bold text-[var(--color-primary)] tabular-nums">
              {avgLabel}
            </div>
          </Card>

          <Card className="p-4">
            <div className="text-xs font-semibold text-slate-500">A corrigir</div>
            <div className="mt-1 text-base font-bold text-[var(--color-primary)] tabular-nums">
              {ls?.pending ?? 0}
            </div>
          </Card>
        </div>

        {/* Reinício completo do assunto */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            loading={resetBusy}
            onClick={() => void handleResetLesson()}
          >
            {!resetBusy && <RotateCcw className="h-4 w-4" aria-hidden="true" />}
            <span>{resetBusy ? 'Reiniciando…' : 'Reiniciar este assunto do aluno'}</span>
          </Button>
        </div>

        {/* Barra de filtros */}
        <div
          className="flex flex-wrap items-center gap-2"
          role="toolbar"
          aria-label="Filtrar atividades do aluno"
        >
          <span className="text-xs font-semibold text-slate-500 mr-1">Mostrar:</span>
          {FILTERS.map((f) => {
            const active = filter === f.key;
            return (
              <button
                key={f.key}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(f.key)}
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

        {!lessonData ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm font-semibold text-slate-600">
            <Loader2 className="h-5 w-5 animate-spin text-[var(--color-accent)]" aria-hidden="true" />
            <span>Carregando questões do assunto {upperLesson}…</span>
          </div>
        ) : filteredItems.length === 0 ? (
          <Card className="p-6 text-center text-sm text-slate-500">
            Nenhuma atividade neste filtro.
          </Card>
        ) : (
          <div className="flex flex-col gap-3">
            {filteredItems.map((item) => {
              const gEntry = gradingIndex?.[item.id];
              const lAct = lessonData.activities.find((a) => a.id === item.id);
              const qDefs = gEntry?.questions ?? lAct?.questions ?? [];
              return (
                <ActivityReviewCard
                  key={item.id}
                  studentCode={student.code}
                  item={item}
                  gradingQuestions={qDefs}
                  lessonActivity={lAct}
                  defaultOpen={focusId === item.id}
                />
              );
            })}
          </div>
        )}

        {/* Paginação entre assuntos da unidade */}
        <nav
          aria-label="Navegação entre assuntos do aluno"
          className="flex flex-wrap items-center justify-between gap-3 pt-2"
        >
          {prevLesson ? (
            <Link
              to={`/professor/aluno/${student.code}/licao/${prevLesson}`}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--color-border-hover)] bg-white px-4 text-sm font-semibold text-[var(--color-primary)] hover:bg-[var(--color-surface-alt)]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Assunto anterior ({prevLesson})
            </Link>
          ) : (
            <Link
              to={`/professor/aluno/${student.code}/unidade/${parsedUnit}`}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--color-border-hover)] bg-white px-4 text-sm font-semibold text-[var(--color-primary)] hover:bg-[var(--color-surface-alt)]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Assuntos da Unidade {parsedUnit}
            </Link>
          )}

          {nextLesson ? (
            <Link
              to={`/professor/aluno/${student.code}/licao/${nextLesson}`}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--color-accent)] px-4 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Próximo assunto ({nextLesson})
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          ) : (
            <Link
              to={`/professor/aluno/${student.code}/unidade/${parsedUnit}`}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--color-accent)] px-4 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Voltar aos assuntos
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          )}
        </nav>
      </div>
    </AppShell>
  );
}
