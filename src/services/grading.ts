import type { QuestionDef } from '@/types';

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
  q: Pick<QuestionDef, 'answers' | 'caseSensitive' | 'checkPunct'>,
  userVal: string,
): boolean {
  const answers = (q.answers ?? []).map((a) => norm(a, q.caseSensitive, q.checkPunct));
  const user = norm(userVal, q.caseSensitive, q.checkPunct);
  return answers.includes(user);
}

export function computeActivityScore(
  questions: Pick<QuestionDef, 'answers' | 'caseSensitive' | 'checkPunct'>[],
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
