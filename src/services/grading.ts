import type { GradingQuestion, ServerGrading } from '@/types';

/*
 * norm/isQuestionCorrect/computeActivityScore: usados SÓ nas telas do professor,
 * com o índice de correção vindo do servidor. A regra de normalização é espelhada
 * em public._normalizar_resposta (migração 008) — altere as duas juntas.
 */

export function norm(t: string, cs = false, punct = false): string {
  let s = (t || '')
    .replace(/[\u2018\u2019`\u00B4]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
  if (!punct) {
    s = s.replace(/[.?!]$/, '');
  }
  if (typeof s.normalize === 'function') {
    s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  return cs ? s : s.toLowerCase();
}

export function isQuestionCorrect(
  q: Pick<GradingQuestion, 'answers' | 'caseSensitive' | 'checkPunct'>,
  userVal: string,
): boolean {
  const answers = (q.answers ?? []).map((a) => norm(a, q.caseSensitive, q.checkPunct));
  const user = norm(userVal, q.caseSensitive, q.checkPunct);
  return answers.includes(user);
}

export function computeActivityScore(
  questions: Pick<GradingQuestion, 'answers' | 'caseSensitive' | 'checkPunct'>[],
  vals: string[],
  teacherScore?: number | null,
): { score: number; total: number; autoScore: number; adjusted: boolean } {
  const total = questions.length;
  let autoScore = 0;
  for (let i = 0; i < total; i++) {
    if (isQuestionCorrect(questions[i], vals[i] ?? '')) {
      autoScore++;
    }
  }
  const hasTeacherOverride =
    typeof teacherScore === 'number' && Number.isFinite(teacherScore);
  const score = hasTeacherOverride
    ? Math.max(0, Math.min(total, teacherScore))
    : autoScore;
  return {
    score,
    total,
    autoScore,
    adjusted: hasTeacherOverride && teacherScore !== autoScore,
  };
}

/**
 * Resumo da nota a partir da correção feita no servidor (`estado.correcao`).
 * `pending` = atividade enviada, mas a correção ainda não voltou do servidor
 * (ex.: envio na fila offline).
 */
export function summarizeServerGrading(
  correcao: ServerGrading | null | undefined,
  fallbackTotal: number,
  teacherScore?: number | null,
): { score: number; total: number; autoScore: number; adjusted: boolean; pending: boolean } {
  const total = typeof correcao?.total === 'number' ? correcao.total : fallbackTotal;
  const autoScore = typeof correcao?.score === 'number' ? correcao.score : 0;
  const hasTeacherOverride =
    typeof teacherScore === 'number' && Number.isFinite(teacherScore);
  const score = hasTeacherOverride
    ? Math.max(0, Math.min(total, teacherScore))
    : autoScore;
  return {
    score,
    total,
    autoScore,
    adjusted: hasTeacherOverride && !!correcao && teacherScore !== autoScore,
    pending: !correcao,
  };
}
