import { useEffect, useState } from 'react';
import { courseManifest, LESSON_ORDER, loadGradingIndex } from '@/data/lessons';
import { OPT_LISTS } from '@/data/optLists';
import { UNITS_META } from '@/data/units';
import { computeActivityScore } from '@/services/grading';
import { stateKey } from '@/services/outbox';
import type {
  ActivityMode,
  ActivityState,
  GradingIndex,
  GradingQuestion,
  LessonCode,
  Skill,
  Student,
} from '@/types';

let cachedGradingIndex: GradingIndex | null = null;
let gradingPromise: Promise<GradingIndex> | null = null;

export function getCachedGradingIndex(): Promise<GradingIndex> {
  if (cachedGradingIndex) return Promise.resolve(cachedGradingIndex);
  if (!gradingPromise) {
    gradingPromise = loadGradingIndex().then((idx) => {
      cachedGradingIndex = idx;
      return idx;
    });
  }
  return gradingPromise;
}

export function useGradingIndex() {
  const [gradingIndex, setGradingIndex] = useState<GradingIndex | null>(cachedGradingIndex);

  useEffect(() => {
    if (cachedGradingIndex) {
      setGradingIndex(cachedGradingIndex);
      return;
    }
    let cancelled = false;
    void getCachedGradingIndex().then((idx) => {
      if (!cancelled) setGradingIndex(idx);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return { gradingIndex, loading: gradingIndex === null };
}

export function normalizeSearch(t: string): string {
  let s = String(t || '');
  if (typeof s.normalize === 'function') {
    s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  return s.toLowerCase().replace(/\s+/g, ' ').trim();
}

export function formatDatePtBr(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('pt-BR');
}

export function getStudentsOfTeacher(
  students: Record<string, Student>,
  teacherEmail: string,
): Student[] {
  const cleanEmail = teacherEmail.trim().toLowerCase();
  return Object.values(students)
    .filter((s) => !cleanEmail || (s.teacher ?? '').toLowerCase() === cleanEmail)
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }));
}

export interface StudentActivityItem {
  lesson: LessonCode;
  id: string;
  mode: ActivityMode;
  skill: Skill;
  title: string;
  state: ActivityState | null;
  pending: boolean;
  score?: { score: number; total: number; autoScore: number; adjusted: boolean };
}

export interface StudentLessonProgress {
  done: number;
  total: number;
  pending: number;
  gradedSum: number;
  gradedTotal: number;
  items: StudentActivityItem[];
}

export interface StudentProgressSummary {
  done: number;
  total: number;
  pending: number;
  gradedSum: number;
  gradedTotal: number;
  current: LessonCode | null;
  next: StudentActivityItem | null;
  last: string | null;
  lessons: Record<string, StudentLessonProgress>;
  skills: Record<Skill, { sum: number; total: number }>;
}

export function getStudentProgress(
  code: string,
  states: Record<string, ActivityState>,
  gradingIndex: GradingIndex | null,
): StudentProgressSummary {
  const p: StudentProgressSummary = {
    done: 0,
    total: 0,
    pending: 0,
    gradedSum: 0,
    gradedTotal: 0,
    current: null,
    next: null,
    last: null,
    lessons: {},
    skills: {
      reading: { sum: 0, total: 0 },
      writing: { sum: 0, total: 0 },
      speaking: { sum: 0, total: 0 },
      listening: { sum: 0, total: 0 },
    },
  };

  for (const lc of LESSON_ORDER) {
    const acts = courseManifest.activities.filter((a) => a.lesson === lc);
    const ls: StudentLessonProgress = {
      done: 0,
      total: acts.length,
      pending: 0,
      gradedSum: 0,
      gradedTotal: 0,
      items: [],
    };

    for (const actMeta of acts) {
      const st = states[stateKey(code, lc, actMeta.id)] ?? null;
      const item: StudentActivityItem = {
        lesson: lc,
        id: actMeta.id,
        mode: actMeta.mode,
        skill: actMeta.skill,
        title: actMeta.title,
        state: st,
        pending: false,
      };

      if (st?.done) {
        ls.done++;
        if (actMeta.mode === 'graded') {
          const gEntry = gradingIndex?.[actMeta.id];
          const qDefs = gEntry?.questions ?? [];
          const sc = computeActivityScore(qDefs, st.vals ?? [], st.teacherScore);
          item.score = sc;
          ls.gradedSum += sc.score;
          ls.gradedTotal += sc.total;
          p.skills[actMeta.skill].sum += sc.score;
          p.skills[actMeta.skill].total += sc.total;
        }
        item.pending =
          (actMeta.mode === 'open' && !st.feedback) ||
          (actMeta.mode === 'practice' && !st.teacherConfirmed);
        if (item.pending) ls.pending++;
        if (st.submittedAt && (!p.last || st.submittedAt > p.last)) {
          p.last = st.submittedAt;
        }
      } else if (!p.next) {
        p.next = item;
      }

      ls.items.push(item);
    }

    p.done += ls.done;
    p.total += ls.total;
    p.pending += ls.pending;
    p.gradedSum += ls.gradedSum;
    p.gradedTotal += ls.gradedTotal;
    if (!p.current && ls.done < ls.total) p.current = lc;
    p.lessons[lc] = ls;
  }

  return p;
}

export interface PendingReviewItem {
  student: Student;
  item: StudentActivityItem;
}

export function collectPendingItems(
  students: Record<string, Student>,
  teacherEmail: string,
  states: Record<string, ActivityState>,
  gradingIndex: GradingIndex | null,
): PendingReviewItem[] {
  const rows: PendingReviewItem[] = [];
  for (const s of getStudentsOfTeacher(students, teacherEmail)) {
    const p = getStudentProgress(s.code, states, gradingIndex);
    for (const lc of LESSON_ORDER) {
      const ls = p.lessons[lc];
      if (!ls) continue;
      for (const item of ls.items) {
        if (item.pending) rows.push({ student: s, item });
      }
    }
  }
  return rows.sort((a, b) => {
    const da = a.item.state?.submittedAt ?? '';
    const db = b.item.state?.submittedAt ?? '';
    return da < db ? -1 : da > db ? 1 : 0;
  });
}

export function formatDisplayAnswer(question: GradingQuestion, rawVal: string): string {
  const val = rawVal ?? '';
  if (!val) return '(em branco)';

  if (question.type === 'radio') {
    const found = question.options?.find((o) => o.value === val);
    return found ? found.label : val;
  }

  if (question.type === 'select') {
    const list = question.optsKey ? OPT_LISTS[question.optsKey] : question.options;
    const found = list?.find((o) => o.value === val);
    return found ? found.label : val;
  }

  if (question.type === 'stress' || question.type === 'multi') {
    const parts = val.split(',').filter(Boolean);
    const labels = parts.map((idx) => {
      const chip = question.chips?.find((c) => c.idx === idx);
      return chip ? chip.label : idx;
    });
    return labels.join(' + ');
  }

  return val;
}

export interface TeacherStudentUnitStatus {
  num: number;
  title: string;
  subtitle: string;
  done: number;
  total: number;
  pending: number;
  status: 'done' | 'progress' | 'avail' | 'locked';
  accessible: boolean;
}

/** Calcula status real das 6 unidades do aluno (sempre ignora dev-unit-tools). */
export function getStudentUnitsStatus(
  code: string,
  states: Record<string, ActivityState>,
): TeacherStudentUnitStatus[] {
  const result: TeacherStudentUnitStatus[] = [];

  for (let i = 0; i < UNITS_META.length; i++) {
    const u = UNITS_META[i];
    let done = 0;
    let total = 0;
    let pending = 0;

    for (const lc of u.lessons) {
      const acts = courseManifest.activities.filter((a) => a.lesson === lc);
      total += acts.length;
      for (const a of acts) {
        const st = states[stateKey(code, lc, a.id)];
        if (st?.done) {
          done++;
          if ((a.mode === 'open' && !st.feedback) || (a.mode === 'practice' && !st.teacherConfirmed)) {
            pending++;
          }
        }
      }
    }

    const prevDone = i === 0 || result[i - 1].status === 'done';
    let status: TeacherStudentUnitStatus['status'] = 'locked';
    if (prevDone) {
      if (total > 0 && done === total) status = 'done';
      else if (done > 0) status = 'progress';
      else status = 'avail';
    }

    result.push({
      num: u.num,
      title: u.title,
      subtitle: u.subtitle,
      done,
      total,
      pending,
      status,
      accessible: prevDone,
    });
  }

  return result;
}
