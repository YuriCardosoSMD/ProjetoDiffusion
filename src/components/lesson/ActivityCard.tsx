import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Headphones,
  MessageSquare,
  Mic,
  PenLine,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge, Button, Card, type BadgeVariant } from '@/components/ui';
import { useApp, useDialog } from '@/contexts/useApp';
import { cn } from '@/lib/cn';
import { OPEN_ANSWER_MAX_LEN, SHORT_ANSWER_MAX_LEN, formatCharNum } from '@/lib/validation';
import { summarizeServerGrading } from '@/services/grading';
import { loadDraftState, removeDraftState, saveDraftState } from '@/services/outbox';
import { errorHas, friendlyDbError } from '@/services/supabase';
import type { ActivityData, ActivityState, Skill } from '@/types';
import { ContentRenderer } from './ContentRenderer';
import { SpeakingRecorder } from './SpeakingRecorder';

const SKILL_BORDER: Record<Skill, string> = {
  reading: 'border-l-4 border-l-[var(--color-reading)]',
  writing: 'border-l-4 border-l-[var(--color-writing)]',
  speaking: 'border-l-4 border-l-[var(--color-speaking)]',
  listening: 'border-l-4 border-l-[var(--color-listening)]',
};

const SKILL_LABEL: Record<Skill, string> = {
  reading: 'Reading',
  writing: 'Writing',
  speaking: 'Speaking',
  listening: 'Listening',
};

function SkillIcon({ skill }: { skill: Skill }) {
  if (skill === 'reading') return <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />;
  if (skill === 'writing') return <PenLine className="h-3.5 w-3.5" aria-hidden="true" />;
  if (skill === 'speaking') return <Mic className="h-3.5 w-3.5" aria-hidden="true" />;
  return <Headphones className="h-3.5 w-3.5" aria-hidden="true" />;
}

export interface ActivityCardProps {
  activity: ActivityData;
  lessonCode: string;
  savedState: ActivityState | null;
}

export function ActivityCard({ activity, lessonCode, savedState }: ActivityCardProps) {
  const { session, saveStudentActivity, checkStudentActivity } = useApp();
  const { alert, confirm } = useDialog();
  const studentCode = session?.role === 'student' ? session.code ?? '' : '';

  const [open, setOpen] = useState(false);
  const [vals, setVals] = useState<string[]>(() => activity.questions.map(() => ''));
  const [checks, setChecks] = useState<boolean[]>(() => activity.checks.map(() => false));
  const [checkedOnce, setCheckedOnce] = useState(false);
  const [preCheckMsg, setPreCheckMsg] = useState('');
  const [checking, setChecking] = useState(false);
  const [hasDraft, setHasDraft] = useState(false);

  const draftTimerRef = useRef<number | null>(null);

  const done = !!savedState?.done;

  // Sincroniza estado salvo do servidor/cache ou rascunho local
  useEffect(() => {
    if (savedState?.done) {
      setVals(activity.questions.map((_, i) => savedState.vals?.[i] ?? ''));
      setChecks(activity.checks.map((_, i) => !!(savedState.checks?.[i])));
      setCheckedOnce(!!savedState.checked);
      setPreCheckMsg('');
      setHasDraft(false);
      return;
    }
    setCheckedOnce(!!savedState?.checked);
    const draft = loadDraftState(lessonCode, studentCode, activity.id);
    if (draft) {
      const nextVals = activity.questions.map((_, i) => draft.vals?.[i] ?? '');
      const nextChecks = activity.checks.map((_, i) => !!(draft.checks?.[i]));
      setVals(nextVals);
      setChecks(nextChecks);
      setHasDraft(nextVals.some((v) => v.trim() !== '') || nextChecks.some(Boolean));
    } else {
      setVals(activity.questions.map(() => ''));
      setChecks(activity.checks.map(() => false));
      setHasDraft(false);
    }
  }, [activity.checks, activity.id, activity.questions, lessonCode, savedState, studentCode]);

  useEffect(() => {
    return () => {
      if (draftTimerRef.current !== null) window.clearTimeout(draftTimerRef.current);
    };
  }, []);

  const scheduleDraftSave = (nextVals: string[], nextChecks: boolean[]) => {
    if (done || !studentCode) return;
    if (draftTimerRef.current !== null) window.clearTimeout(draftTimerRef.current);
    draftTimerRef.current = window.setTimeout(() => {
      const anyContent = nextVals.some((v) => v.trim() !== '') || nextChecks.some(Boolean);
      if (anyContent) {
        saveDraftState(lessonCode, studentCode, activity.id, {
          vals: nextVals,
          checks: nextChecks,
        });
        setHasDraft(true);
      } else {
        removeDraftState(lessonCode, studentCode, activity.id);
        setHasDraft(false);
      }
    }, 400);
  };

  const handleValChange = (idx: number, nextVal: string) => {
    if (done) return;
    const next = vals.slice();
    next[idx] = nextVal;
    setVals(next);
    scheduleDraftSave(next, checks);
  };

  const handleCheckChange = (idx: number, checked: boolean) => {
    if (done) return;
    const next = checks.slice();
    next[idx] = checked;
    setChecks(next);
    scheduleDraftSave(vals, next);
  };

  // A conferência é feita no servidor (aluno_verificar): o navegador não tem o gabarito.
  const handlePreCheck = async () => {
    if (done || checkedOnce || checking || activity.mode !== 'graded') return;
    setChecking(true);
    try {
      const { score, total } = await checkStudentActivity(
        lessonCode,
        activity.id,
        vals.map((v) => v.trim()),
      );
      setCheckedOnce(true);
      setPreCheckMsg(`Você acertou ${score} de ${total} até agora. Revise antes de enviar.`);
    } catch (err) {
      if (errorHas(err, 'VERIFICACAO_JA_USADA')) {
        setCheckedOnce(true);
        setPreCheckMsg('A verificação desta atividade já foi usada.');
      } else if (!errorHas(err, 'SESSAO_INVALIDA')) {
        toast.error(friendlyDbError(err));
      }
    } finally {
      setChecking(false);
    }
  };

  const handleSubmit = async () => {
    if (done) return;

    // Validar limites de caracteres
    for (let i = 0; i < activity.questions.length; i++) {
      const q = activity.questions[i];
      const maxLen = q.maxLength ?? (q.type === 'textarea' ? OPEN_ANSWER_MAX_LEN : SHORT_ANSWER_MAX_LEN);
      if ((vals[i] ?? '').length > maxLen) {
        await alert(
          `Uma das respostas ultrapassou o limite máximo de ${formatCharNum(maxLen)} caracteres. Reduza o texto antes de enviar.`,
          'Texto muito longo',
        );
        return;
      }
    }

    if (activity.mode === 'practice') {
      if (!checks.some(Boolean)) return;
      if (draftTimerRef.current !== null) window.clearTimeout(draftTimerRef.current);
      removeDraftState(lessonCode, studentCode, activity.id);
      setHasDraft(false);
      saveStudentActivity(lessonCode, activity.id, {
        done: true,
        vals: vals.map((v) => v.trim()),
        checks,
        submittedAt: new Date().toISOString(),
      });
      toast.success('Prática registrada.');
      return;
    }

    if (activity.mode === 'open') {
      const hasEmpty = activity.questions.some((_, i) => !(vals[i] ?? '').trim());
      if (hasEmpty) {
        await alert(
          activity.questions.length > 1
            ? 'Preencha todos os campos e escreva sua resposta antes de enviar.'
            : 'Escreva sua resposta antes de enviar.',
          'Campos obrigatórios',
        );
        return;
      }
    }

    let confirmMsg =
      'Envio único: depois de enviar, você não poderá alterar as respostas. Deseja enviar?';
    if (activity.mode === 'graded') {
      const blanks = activity.questions.filter((_, i) => !(vals[i] ?? '').trim()).length;
      if (blanks > 0) {
        confirmMsg = `Você deixou ${blanks} questão(ões) em branco. Envio único: não será possível alterar. Deseja enviar?`;
      }
    }

    const ok = await confirm(confirmMsg, 'Confirmar envio');
    if (!ok) return;

    if (draftTimerRef.current !== null) window.clearTimeout(draftTimerRef.current);
    removeDraftState(lessonCode, studentCode, activity.id);
    setHasDraft(false);
    setPreCheckMsg('');

    saveStudentActivity(lessonCode, activity.id, {
      done: true,
      checked: checkedOnce,
      vals: vals.map((v) => v.trim()),
      checks,
      submittedAt: new Date().toISOString(),
    });
    toast.success('Atividade enviada.');
  };

  // Badge de status
  let statusBadge: { variant: BadgeVariant; label: string } = {
    variant: 'pending',
    label: 'Status: Pendente',
  };
  const gradedSummary =
    done && activity.mode === 'graded'
      ? summarizeServerGrading(
          savedState?.correcao,
          activity.questions.length,
          savedState?.teacherScore,
        )
      : null;

  if (done) {
    if (gradedSummary) {
      statusBadge = gradedSummary.pending
        ? { variant: 'done', label: 'Status: Enviada (corrigindo…)' }
        : { variant: 'done', label: `Concluída: ${gradedSummary.score}/${gradedSummary.total}` };
    } else if (activity.mode === 'open') {
      statusBadge = savedState?.feedback
        ? { variant: 'done', label: 'Status: Corrigida' }
        : { variant: 'done', label: 'Status: Enviada (aguardando)' };
    } else {
      statusBadge = savedState?.teacherConfirmed
        ? { variant: 'done', label: 'Status: Praticada (confirmada)' }
        : { variant: 'done', label: 'Status: Praticada (autoavaliação)' };
    }
  }

  const anyChecked = checks.some(Boolean);
  const toggleLabel = open
    ? 'Fechar atividade'
    : done
      ? 'Ver atividade'
      : 'Abrir atividade';

  return (
    <Card
      data-activity-card={activity.id}
      className={cn('overflow-hidden', SKILL_BORDER[activity.skill])}
    >
      <div
        className={cn(
          'flex flex-wrap items-start justify-between gap-4 p-4 sm:p-5',
          open && 'border-b border-[var(--color-border)] bg-[var(--color-surface-alt)]/50',
        )}
      >
        <div className="flex flex-col gap-1.5 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="neutral">Assunto {activity.lesson}</Badge>
            <Badge variant={activity.skill}>
              <SkillIcon skill={activity.skill} />
              {SKILL_LABEL[activity.skill]}
            </Badge>
            <Badge variant="neutral">{activity.modeBadge}</Badge>
            <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>
          </div>
          <h3 className="text-base font-bold text-[var(--color-primary)]">{activity.title}</h3>
          <p className="text-sm text-slate-600">{activity.description}</p>
        </div>

        <div className="flex flex-col items-end gap-1 shrink-0">
          <Button
            type="button"
            size="sm"
            variant={open ? 'secondary' : 'primary'}
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
          >
            <span>{toggleLabel}</span>
            {open ? (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>
          {activity.attemptNote && (
            <span className="text-[11px] font-medium text-slate-500">{activity.attemptNote}</span>
          )}
        </div>
      </div>

      {open && (
        <div className="p-4 sm:p-5 space-y-5 bg-white">
          {activity.parts.map((part, pIdx) => (
            <div key={pIdx} className="space-y-2.5">
              {part.title && (
                <h4 className="text-sm font-bold text-[var(--color-primary)]">{part.title}</h4>
              )}
              {part.instruction && part.instruction.length > 0 && (
                <div className="text-sm text-slate-600">
                  <ContentRenderer
                    nodes={part.instruction}
                    scopeId={`${activity.id}-p${pIdx}-inst`}
                  />
                </div>
              )}
              <ContentRenderer
                nodes={part.content}
                scopeId={`${activity.id}-p${pIdx}`}
                questions={activity.questions}
                vals={vals}
                onValChange={handleValChange}
                checks={checks}
                onCheckChange={handleCheckChange}
                locked={done}
                submitted={done}
                mode={activity.mode}
                results={gradedSummary ? savedState?.correcao?.itens : undefined}
              />
            </div>
          ))}

          {activity.mode === 'practice' && activity.skill === 'speaking' && (
            <SpeakingRecorder activityId={activity.id} />
          )}

          {!done && (
            <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-[var(--color-border)]">
              {activity.mode === 'graded' && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={checkedOnce || checking}
                  loading={checking}
                  onClick={() => void handlePreCheck()}
                >
                  Verificar (prática)
                </Button>
              )}

              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={activity.mode === 'practice' && !anyChecked}
                onClick={() => void handleSubmit()}
              >
                {activity.submitLabel}
              </Button>

              {activity.mode === 'practice' && !anyChecked && (
                <span className="text-xs text-slate-500">
                  Marque pelo menos 1 item da autoavaliação para concluir.
                </span>
              )}

              {activity.submitNote && activity.mode !== 'practice' && (
                <span className="text-xs text-slate-500">{activity.submitNote}</span>
              )}

              {hasDraft && (
                <span className="ml-auto text-xs font-medium text-slate-500">
                  Rascunho salvo neste aparelho
                </span>
              )}
            </div>
          )}

          {preCheckMsg && !done && (
            <div
              role="status"
              className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-sm font-semibold text-blue-900 tabular-nums"
            >
              {preCheckMsg}
            </div>
          )}

          {done && (
            <div
              role="status"
              className="rounded-xl border border-[var(--color-border-hover)] border-l-4 border-l-[var(--color-accent)] bg-[var(--color-surface-alt)] px-4 py-3 text-sm space-y-2"
            >
              {gradedSummary?.pending && (
                <div className="font-semibold text-[var(--color-primary)]">
                  Enviado! Sua nota e as correções aparecem assim que a atividade
                  sincronizar com o servidor.
                </div>
              )}

              {gradedSummary && !gradedSummary.pending && (
                <div className="font-bold text-[var(--color-primary)] tabular-nums">
                  {gradedSummary.adjusted
                    ? `Nota ajustada pelo professor: ${gradedSummary.score}/${gradedSummary.total} (correção automática: ${gradedSummary.autoScore}/${gradedSummary.total}).`
                    : gradedSummary.score === gradedSummary.total
                      ? `Parabéns! Você acertou ${gradedSummary.score}/${gradedSummary.total}.`
                      : `Você acertou ${gradedSummary.score} de ${gradedSummary.total}. Veja as correções acima.`}
                </div>
              )}

              {activity.mode === 'open' && (
                <div className="font-semibold text-[var(--color-primary)]">
                  {savedState?.feedback
                    ? 'Atividade corrigida pelo professor.'
                    : 'Enviado! Aguardando correção do professor.'}
                </div>
              )}

              {activity.mode === 'practice' && (
                <div className="font-semibold text-[var(--color-primary)]">
                  Prática registrada.{' '}
                  {savedState?.teacherConfirmed ? (
                    <span className="inline-flex items-center gap-1 text-[var(--color-ok)]">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      Confirmada pelo professor.
                    </span>
                  ) : (
                    'Seu professor vai conferir na próxima aula.'
                  )}
                </div>
              )}

              {savedState?.feedback && (
                <div className="rounded-lg border border-[var(--color-border)] bg-white p-3 text-sm text-slate-800">
                  <div className="mb-1 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--color-primary)]">
                    <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                    Comentário do professor
                  </div>
                  <p className="whitespace-pre-wrap">{savedState.feedback}</p>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
