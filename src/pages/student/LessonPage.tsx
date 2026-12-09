import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronRight,
  Loader2,
  Square,
} from 'lucide-react';
import { AppShell } from '@/components/layout';
import { ActivityCard } from '@/components/lesson/ActivityCard';
import { ContentRenderer } from '@/components/lesson/ContentRenderer';
import { Card, ProgressBar } from '@/components/ui';
import { useApp } from '@/contexts/AppContext';
import { LESSON_ORDER, loadLesson } from '@/data/lessons';
import { cn } from '@/lib/cn';
import { prefersReducedMotion } from '@/lib/validation';
import { useAudioPlayer } from '@/services/audio';
import { isLessonVisited, markLessonVisited } from '@/services/outbox';
import type { LessonCode, LessonData, Skill } from '@/types';

const SKILL_FILTERS: Array<{ key: 'all' | Skill; label: string }> = [
  { key: 'all', label: 'Todas' },
  { key: 'reading', label: 'Reading' },
  { key: 'writing', label: 'Writing' },
  { key: 'speaking', label: 'Speaking' },
  { key: 'listening', label: 'Listening' },
];

export function LessonPage() {
  const { unitNum, lessonCode } = useParams<{ unitNum: string; lessonCode: string }>();
  const upperCode = (lessonCode ?? '').toUpperCase() as LessonCode;
  const parsedUnit = Number(unitNum);
  const validCode = LESSON_ORDER.includes(upperCode) && parseInt(upperCode, 10) === parsedUnit;

  const {
    session,
    syncStatus,
    pendingOpsCount,
    logout,
    refreshSession,
    isUnitAccessible,
    getActivityState,
    countCompletedInLesson,
  } = useApp();
  const { slow, toggleSlow, stop } = useAudioPlayer();

  const [lesson, setLesson] = useState<LessonData | null>(null);
  const [loading, setLoading] = useState(true);
  const [skillFilter, setSkillFilter] = useState<'all' | Skill>('all');
  const [supportOpen, setSupportOpen] = useState(true);

  const activitiesSectionRef = useRef<HTMLElement | null>(null);

  const studentCode = session?.role === 'student' ? session.code ?? '' : '';

  useEffect(() => {
    if (!validCode) return;
    void refreshSession(15000);
  }, [refreshSession, validCode]);

  useEffect(() => {
    if (!validCode) return;
    let cancelled = false;
    setLoading(true);
    setSkillFilter('all');

    const visited = studentCode ? isLessonVisited(upperCode, studentCode) : false;
    setSupportOpen(!visited);
    if (studentCode && !visited) {
      markLessonVisited(upperCode, studentCode);
    }

    void loadLesson(upperCode).then((data) => {
      if (!cancelled) {
        setLesson(data);
        setLoading(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [studentCode, upperCode, validCode]);

  if (!validCode || !isUnitAccessible(parsedUnit)) {
    return <Navigate to="/unidades" replace />;
  }

  const orderIdx = LESSON_ORDER.indexOf(upperCode);
  const prevCode = orderIdx > 0 ? LESSON_ORDER[orderIdx - 1] : null;
  const nextCode = orderIdx >= 0 && orderIdx + 1 < LESSON_ORDER.length ? LESSON_ORDER[orderIdx + 1] : null;
  const prevSameUnit = prevCode && parseInt(prevCode, 10) === parsedUnit ? prevCode : null;
  const nextSameUnit = nextCode && parseInt(nextCode, 10) === parsedUnit ? nextCode : null;

  const { done, total } = countCompletedInLesson(upperCode);
  const filteredActivities = lesson
    ? lesson.activities.filter((a) => skillFilter === 'all' || a.skill === skillFilter)
    : [];

  return (
    <AppShell
      user={session}
      syncStatus={syncStatus}
      pendingOpsCount={pendingOpsCount}
      breadcrumbs={[
        { label: 'Unidades', to: '/unidades' },
        { label: `Unidade ${parsedUnit}`, to: `/unidade/${parsedUnit}` },
        { label: upperCode },
      ]}
      onLogout={() => void logout()}
    >
      {loading || !lesson ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm font-semibold text-slate-600">
          <Loader2 className="h-5 w-5 animate-spin text-[var(--color-accent)]" aria-hidden="true" />
          <span>Carregando lição {upperCode}…</span>
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {/* Bloco A — Cabeçalho do capítulo */}
          <header className="rounded-xl bg-[var(--color-primary)] p-5 text-white shadow-sm sm:p-6">
            <div className="text-xs font-bold uppercase tracking-wider text-sky-200">
              {lesson.eyebrow}
            </div>
            <h1 tabIndex={-1} className="mt-1 text-2xl font-bold sm:text-3xl">
              {lesson.title}
            </h1>
            <p className="mt-1.5 text-sm text-slate-200">{lesson.subtitle}</p>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={slow}
                onClick={toggleSlow}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                  slow
                    ? 'border-sky-300 bg-sky-500/30 text-white'
                    : 'border-white/25 bg-white/10 text-white hover:bg-white/20',
                )}
              >
                <span>🐢 Lento</span>
              </button>

              <button
                type="button"
                onClick={stop}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
              >
                <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                <span>Parar</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  activitiesSectionRef.current?.scrollIntoView({
                    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
                    block: 'start',
                  });
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
              >
                <span>Ir para atividades</span>
                <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </header>

          {/* Bloco B — Introdução */}
          <Card className="p-5 sm:p-6 space-y-4">
            <h2 className="text-lg font-bold text-[var(--color-primary)]">
              Introdução ao capítulo
            </h2>
            <div className="space-y-2.5 text-sm text-slate-700 leading-relaxed">
              {lesson.intro.paragraphs.map((pNodes, idx) => (
                <p key={idx}>
                  <ContentRenderer nodes={pNodes} scopeId={`${upperCode}-intro-${idx}`} />
                </p>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {lesson.intro.topics.map((topic, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-alt)]/50 p-4"
                >
                  <h3 className="text-sm font-bold text-[var(--color-primary)] mb-2">
                    {topic.title}
                  </h3>
                  <div className="text-sm text-slate-700">
                    <ContentRenderer nodes={topic.body} scopeId={`${upperCode}-topic-${idx}`} />
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {/* Bloco C — Material de apoio */}
          <Card className="p-5 sm:p-6">
            <details
              open={supportOpen}
              onToggle={(e) => setSupportOpen(e.currentTarget.open)}
            >
              <summary className="flex cursor-pointer items-center gap-2 text-base font-bold text-[var(--color-primary)] list-none">
                <ChevronRight
                  className={cn(
                    'h-4 w-4 shrink-0 transition-transform',
                    supportOpen && 'rotate-90',
                  )}
                  aria-hidden="true"
                />
                <BookOpen className="h-4 w-4 text-[var(--color-accent)]" aria-hidden="true" />
                <span>{lesson.support.summary}</span>
              </summary>

              <div className="mt-4 space-y-4">
                <ContentRenderer nodes={lesson.support.content} scopeId={`${upperCode}-support`} />
              </div>
            </details>
          </Card>

          {/* Bloco D — Atividades */}
          <section ref={activitiesSectionRef} className="space-y-4">
            <Card className="p-5 sm:p-6 space-y-4">
              <h2 className="text-lg font-bold text-[var(--color-primary)]">
                Atividades deste capítulo
              </h2>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {lesson.skillsOverview.map((item, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-alt)]/60 px-3.5 py-2.5 text-sm text-slate-700"
                  >
                    <strong className="text-[var(--color-primary)]">{item.skill}:</strong>{' '}
                    {item.description}
                  </div>
                ))}
              </div>
            </Card>

            {/* Barra fixa de progresso + filtro */}
            <div className="sticky top-0 z-20 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)]/95 p-4 shadow-sm backdrop-blur-xs space-y-3">
              <ProgressBar
                value={done}
                max={total}
                label={`${done} de ${total} atividades concluídas`}
                showPercentage
              />

              <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="Filtrar por habilidade">
                <span className="text-xs font-semibold text-slate-500 mr-1">Habilidade:</span>
                {SKILL_FILTERS.map((f) => {
                  const active = skillFilter === f.key;
                  return (
                    <button
                      key={f.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSkillFilter(f.key)}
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
                <span className="ml-auto text-xs text-slate-500 tabular-nums">
                  {filteredActivities.length} exibida(s)
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              {filteredActivities.length === 0 ? (
                <Card className="p-6 text-center text-sm text-slate-500">
                  Nenhuma atividade encontrada para a habilidade selecionada.
                </Card>
              ) : (
                filteredActivities.map((act) => (
                  <ActivityCard
                    key={act.id}
                    activity={act}
                    lessonCode={upperCode}
                    savedState={getActivityState(upperCode, act.id)}
                  />
                ))
              )}
            </div>

            {/* Navegação inferior */}
            <nav
              aria-label="Navegação entre lições"
              className="flex flex-wrap items-center justify-between gap-3 pt-4"
            >
              {prevSameUnit ? (
                <Link
                  to={`/unidade/${parsedUnit}/${prevSameUnit}`}
                  className="inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--color-border-hover)] bg-white px-4 text-sm font-semibold text-[var(--color-primary)] hover:bg-[var(--color-surface-alt)]"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Lição anterior ({prevSameUnit})
                </Link>
              ) : (
                <Link
                  to={`/unidade/${parsedUnit}`}
                  className="inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--color-border-hover)] bg-white px-4 text-sm font-semibold text-[var(--color-primary)] hover:bg-[var(--color-surface-alt)]"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Assuntos da Unidade {parsedUnit}
                </Link>
              )}

              {nextSameUnit ? (
                <Link
                  to={`/unidade/${parsedUnit}/${nextSameUnit}`}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--color-accent)] px-4 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  Próxima lição ({nextSameUnit})
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              ) : (
                <Link
                  to={`/unidade/${parsedUnit}`}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--color-accent)] px-4 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  Concluir e voltar aos assuntos
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              )}
            </nav>
          </section>
        </div>
      )}
    </AppShell>
  );
}
