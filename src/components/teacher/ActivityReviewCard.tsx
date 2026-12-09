import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Headphones,
  Mic,
  PenLine,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge, Button, Card, Input, Textarea, type BadgeVariant } from '@/components/ui';
import { useApp, useDialog } from '@/contexts/AppContext';
import { cn } from '@/lib/cn';
import { FEEDBACK_MAX_LEN, formatCharNum } from '@/lib/validation';
import { isQuestionCorrect } from '@/services/grading';
import {
  formatDatePtBr,
  formatDisplayAnswer,
  type StudentActivityItem,
} from '@/services/teacherProgress';
import type { ActivityData, GradingQuestion, Skill, TeacherReviewPayload } from '@/types';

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

export interface ActivityReviewCardProps {
  studentCode: string;
  item: StudentActivityItem;
  gradingQuestions: GradingQuestion[];
  lessonActivity?: ActivityData;
  defaultOpen?: boolean;
}

export function ActivityReviewCard({
  studentCode,
  item,
  gradingQuestions,
  lessonActivity,
  defaultOpen = false,
}: ActivityReviewCardProps) {
  const { reviewStudentActivity, reopenStudentActivity } = useApp();
  const { alert, confirm } = useDialog();

  const st = item.state;
  const isDone = !!st?.done;

  const [open, setOpen] = useState(defaultOpen);
  const [feedback, setFeedback] = useState(st?.feedback ?? '');
  const [scoreInput, setScoreInput] = useState(
    typeof st?.teacherScore === 'number' ? String(st.teacherScore) : '',
  );
  const [statusMsg, setStatusMsg] = useState('');
  const [statusKind, setStatusKind] = useState<'ok' | 'saving' | 'offline' | ''>('');
  const cardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setFeedback(st?.feedback ?? '');
    setScoreInput(typeof st?.teacherScore === 'number' ? String(st.teacherScore) : '');
  }, [st?.feedback, st?.teacherScore]);

  useEffect(() => {
    if (defaultOpen) {
      setOpen(true);
      cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [defaultOpen]);

  let statusBadge: { variant: BadgeVariant; label: string } = {
    variant: 'neutral',
    label: 'Pendente',
  };
  if (isDone) {
    if (item.mode === 'graded' && item.score) {
      const pct = item.score.total > 0 ? Math.round((item.score.score / item.score.total) * 100) : 0;
      statusBadge = {
        variant: 'done',
        label: `${item.score.score}/${item.score.total} (${pct}%)${item.score.adjusted ? ' • ajustada' : ''}`,
      };
    } else if (item.mode === 'open') {
      statusBadge = st?.feedback
        ? { variant: 'done', label: 'Corrigida' }
        : { variant: 'pending', label: 'Aguardando correção' };
    } else {
      statusBadge = st?.teacherConfirmed
        ? { variant: 'done', label: 'Prática confirmada' }
        : { variant: 'pending', label: 'Aguardando confirmação' };
    }
  }

  const handleSave = async () => {
    if (!isDone) return;
    const fb = feedback.trim();
    if (fb.length > FEEDBACK_MAX_LEN) {
      await alert(
        `O comentário pode ter no máximo ${formatCharNum(FEEDBACK_MAX_LEN)} caracteres.`,
        'Texto muito longo',
      );
      return;
    }
    if (item.mode === 'open' && !fb) {
      await alert('Escreva um comentário antes de devolver a correção.', 'Comentário obrigatório');
      return;
    }

    const review: TeacherReviewPayload = {
      feedback: fb || null,
      reviewedAt: new Date().toISOString(),
    };

    if (item.mode === 'graded' && item.score) {
      const raw = scoreInput.trim();
      if (raw === '') {
        review.teacherScore = null;
      } else {
        const n = Number(raw);
        if (!Number.isFinite(n) || n < 0 || n > item.score.total || Math.floor(n) !== n) {
          await alert(
            `A nota deve ser um número inteiro entre 0 e ${item.score.total}.`,
            'Nota inválida',
          );
          return;
        }
        review.teacherScore = n;
      }
    }

    if (item.mode === 'practice') {
      review.teacherConfirmed = true;
    }

    setStatusMsg('Salvando…');
    setStatusKind('saving');

    try {
      await reviewStudentActivity(studentCode, item.lesson, item.id, review, () => {
        setStatusMsg('Sem conexão — será enviada automaticamente');
        setStatusKind('offline');
      });
      setStatusMsg('Correção salva!');
      setStatusKind('ok');
      toast.success(
        item.mode === 'practice' ? 'Prática confirmada e salva.' : 'Correção salva.',
      );
    } catch {
      setStatusMsg('');
      setStatusKind('');
    }
  };

  const handleReopen = async () => {
    const ok = await confirm(
      `Liberar a refação de "${item.title}"? As respostas e a nota atuais serão apagadas.`,
      'Liberar refação',
      true,
    );
    if (!ok) return;
    void reopenStudentActivity(studentCode, item.lesson, item.id);
    toast.info('Refação liberada para o aluno.');
  };

  const vals = st?.vals ?? [];
  const checks = st?.checks ?? [];
  const checkLabels = lessonActivity?.checks ?? [];

  return (
    <div ref={cardRef}>
      <Card className={cn('overflow-hidden', SKILL_BORDER[item.skill])}>
      <div className="flex flex-wrap items-start justify-between gap-3 p-4 sm:p-5">
        <div className="flex flex-col gap-1.5 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={item.skill}>
              <SkillIcon skill={item.skill} />
              {SKILL_LABEL[item.skill]}
            </Badge>
            <Badge variant="neutral">
              {item.mode === 'graded'
                ? 'Em casa'
                : item.mode === 'open'
                  ? 'Produção escrita'
                  : 'Em aula'}
            </Badge>
            {isDone && st?.submittedAt && (
              <span className="text-xs text-slate-500 tabular-nums">
                Entregue em {formatDatePtBr(st.submittedAt)}
              </span>
            )}
          </div>
          <h3 className="text-base font-bold text-[var(--color-primary)]">{item.title}</h3>
        </div>

        <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>
      </div>

      {isDone && (
        <div className="border-t border-[var(--color-border)] bg-[var(--color-surface-alt)]/40 px-4 py-3 sm:px-5">
          <details
            open={open}
            onToggle={(e) => setOpen(e.currentTarget.open)}
            className="group"
          >
            <summary className="flex cursor-pointer items-center gap-1.5 text-sm font-semibold text-[var(--color-primary)] list-none">
              <ChevronRight
                className={cn('h-4 w-4 shrink-0 transition-transform', open && 'rotate-90')}
                aria-hidden="true"
              />
              <span>Ver respostas e corrigir</span>
            </summary>

            <div className="mt-4 space-y-4">
              {item.mode === 'graded' && (
                <>
                  <p className="text-xs text-slate-600">
                    Usou a verificação prévia:{' '}
                    <strong>{st?.checked ? 'sim' : 'não'}</strong>
                  </p>

                  <div className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-white">
                    <table className="w-full border-collapse text-sm">
                      <thead className="bg-[var(--color-surface-alt)]">
                        <tr className="border-b border-[var(--color-border)]">
                          <th className="px-3 py-2 text-left text-xs font-bold uppercase tracking-wider text-slate-600">
                            Questão
                          </th>
                          <th className="px-3 py-2 text-left text-xs font-bold uppercase tracking-wider text-slate-600">
                            Resposta do aluno
                          </th>
                          <th className="px-3 py-2 text-left text-xs font-bold uppercase tracking-wider text-slate-600">
                            Correta
                          </th>
                          <th className="px-3 py-2 text-left text-xs font-bold uppercase tracking-wider text-slate-600">
                            Resultado
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {gradingQuestions.map((q, idx) => {
                          const raw = vals[idx] ?? '';
                          const ok = isQuestionCorrect(q, raw);
                          const expected = q.show || (q.answers?.[0] ?? '—');
                          return (
                            <tr
                              key={idx}
                              className="border-b border-[var(--color-border)] last:border-b-0"
                            >
                              <td className="px-3 py-2 text-slate-700">{q.label}</td>
                              <td className="px-3 py-2 font-medium text-slate-900">
                                {formatDisplayAnswer(q, raw)}
                              </td>
                              <td className="px-3 py-2 text-slate-700">{expected}</td>
                              <td className="px-3 py-2 whitespace-nowrap">
                                {ok ? (
                                  <span className="font-semibold text-[var(--color-ok)]">
                                    ✔ Certa
                                  </span>
                                ) : (
                                  <span className="font-semibold text-[var(--color-bad)]">
                                    ✘ Errada
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {item.mode === 'open' && (
                <div className="rounded-xl border border-[var(--color-border)] bg-[#fffdf8] p-4 space-y-3">
                  {gradingQuestions.map((q, idx) => (
                    <div key={idx} className="space-y-1">
                      {gradingQuestions.length > 1 && (
                        <div className="text-xs font-bold text-slate-600">{q.label}</div>
                      )}
                      <p lang="en" className="whitespace-pre-wrap text-sm text-slate-900">
                        {vals[idx] || '(em branco)'}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {item.mode === 'practice' && (
                <div className="space-y-3">
                  {gradingQuestions.length > 0 && (
                    <div className="rounded-xl border border-[var(--color-border)] bg-white p-3.5 space-y-2">
                      {gradingQuestions.map((q, idx) => (
                        <div key={idx} className="text-sm text-slate-800">
                          <span className="font-semibold text-slate-600">{q.label}: </span>
                          <span lang="en">{vals[idx] || '(em branco)'}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {checkLabels.length > 0 && (
                    <div className="rounded-xl border border-[var(--color-border)] bg-white p-3.5 space-y-1.5">
                      <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Autoavaliação do aluno
                      </div>
                      <ul className="space-y-1 text-sm">
                        {checkLabels.map((lbl, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span aria-hidden="true">{checks[idx] ? '☑' : '☐'}</span>
                            <span className={checks[idx] ? 'text-slate-900' : 'text-slate-500'}>
                              {lbl}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {/* Formulário de correção */}
              <div className="rounded-xl border border-[var(--color-border)] bg-white p-4 space-y-4">
                {item.mode === 'graded' && item.score && (
                  <div className="max-w-xs">
                    <Input
                      type="number"
                      min={0}
                      max={item.score.total}
                      step={1}
                      label={`Nota ajustada (0 a ${item.score.total})`}
                      placeholder={String(item.score.autoScore)}
                      value={scoreInput}
                      onChange={(e) => setScoreInput(e.target.value)}
                      helperText={`Deixe em branco para usar a correção automática (${item.score.autoScore}/${item.score.total}).`}
                    />
                  </div>
                )}

                <Textarea
                  label={
                    item.mode === 'open'
                      ? 'Comentário e correção para o aluno (obrigatório)'
                      : 'Comentário para o aluno (opcional)'
                  }
                  placeholder="Escreva observações, elogios ou correções..."
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value)}
                  maxLength={FEEDBACK_MAX_LEN}
                  rows={3}
                  showCount
                />

                <div className="flex flex-wrap items-center gap-2.5">
                  <Button type="button" size="sm" onClick={() => void handleSave()}>
                    {item.mode === 'practice' && (
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    )}
                    {item.mode === 'practice'
                      ? 'Confirmar prática e salvar'
                      : 'Salvar correção'}
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => void handleReopen()}
                  >
                    Liberar refação
                  </Button>

                  {statusMsg && (
                    <span
                      role="status"
                      className={cn(
                        'text-xs font-semibold',
                        statusKind === 'ok'
                          ? 'text-[var(--color-ok)]'
                          : statusKind === 'offline'
                            ? 'text-[var(--color-bad)]'
                            : 'text-slate-600',
                      )}
                    >
                      {statusMsg}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </details>
        </div>
      )}
      </Card>
    </div>
  );
}
