import type {
  ActivityState,
  OutboxItem,
  OutboxLocalOp,
  OutboxOwner,
  SessionUser,
} from '@/types';

export const SESSION_KEY = 'diffusion_v2_db_session';
export const OUTBOX_KEY = 'diffusion_v2_db_outbox';
export const CACHE_KEY = 'diffusion_v2_db_cache';
export const DEV_UNITS_KEY = 'diffusion_v2_dev_completed_units';
export const MIGRATION_KEY = 'diffusion_v2_migrated';

export const TEACHER_REVIEW_FIELDS = [
  'feedback',
  'teacherScore',
  'teacherConfirmed',
  'reviewedAt',
] as const;

export function cloneJson<T>(obj: T): T {
  return obj == null ? obj : (JSON.parse(JSON.stringify(obj)) as T);
}

export function stateKey(code: string, lesson: string, activity: string): string {
  return `${code}|${lesson}|${activity}`;
}

export function readJsonKey<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeJsonKey(key: string, value: unknown): void {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export function migrateLegacyStorage(): void {
  try {
    if (localStorage.getItem(MIGRATION_KEY) === '1') return;
    Object.keys(localStorage).forEach((k) => {
      if (k.startsWith('diffusion_') && !k.startsWith('diffusion_v2_')) {
        localStorage.removeItem(k);
      }
    });
    localStorage.setItem(MIGRATION_KEY, '1');
  } catch {
    // ignore
  }
}

export function buildOwner(sess: SessionUser | null): OutboxOwner | null {
  if (!sess || !sess.role) return null;
  if (sess.role === 'teacher' && sess.email) {
    return { role: 'teacher', email: String(sess.email).trim().toLowerCase() };
  }
  if (sess.role === 'student' && sess.code) {
    return { role: 'student', code: String(sess.code).trim().toUpperCase() };
  }
  return null;
}

export function ownerKey(owner: OutboxOwner | string | null | undefined): string {
  if (!owner) return '';
  if (typeof owner === 'string') return owner;
  if (owner.role === 'teacher' && owner.email) {
    return `teacher:${String(owner.email).trim().toLowerCase()}`;
  }
  if (owner.role === 'student' && owner.code) {
    return `student:${String(owner.code).trim().toUpperCase()}`;
  }
  return '';
}

export function sameOwner(
  a: OutboxOwner | null | undefined,
  b: OutboxOwner | null | undefined,
): boolean {
  const ka = ownerKey(a);
  const kb = ownerKey(b);
  return !!(ka && kb && ka === kb);
}

export function formatOwner(owner: OutboxOwner | null | undefined): string {
  if (!owner) return 'outro usuário';
  if (owner.role === 'teacher') return owner.email || 'professor';
  if (owner.role === 'student') return owner.code || 'aluno';
  return 'outro usuário';
}

export function newOpId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function readOutbox(currentSession: SessionUser | null = null): OutboxItem[] {
  const raw = readJsonKey<unknown>(OUTBOX_KEY, []);
  const list = Array.isArray(raw) ? raw : [];
  let dirty = false;
  const clean: OutboxItem[] = [];

  for (const item of list) {
    if (!item || typeof item !== 'object') {
      dirty = true;
      continue;
    }
    const op = item as Partial<OutboxItem>;
    if (typeof op.fn !== 'string') {
      dirty = true;
      continue;
    }
    const args =
      op.args && typeof op.args === 'object'
        ? cloneJson(op.args as Record<string, unknown>)
        : {};
    // Nunca mantém p_token salvo no localStorage; ele é injetado apenas no envio.
    if (Object.prototype.hasOwnProperty.call(args, 'p_token')) {
      delete args.p_token;
      dirty = true;
    }
    let id = op.id;
    if (!id) {
      id = newOpId();
      dirty = true;
    }
    let owner = op.owner ?? null;
    if (!ownerKey(owner)) {
      if (currentSession) {
        owner = buildOwner(currentSession);
      } else if (op.fn === 'aluno_salvar' && op.local && 'code' in op.local && op.local.code) {
        owner = { role: 'student', code: String(op.local.code).toUpperCase() };
      }
      if (owner) dirty = true;
    }
    clean.push({
      id,
      fn: op.fn,
      args,
      owner,
      local: op.local ?? null,
    });
  }

  if (dirty) {
    writeJsonKey(OUTBOX_KEY, clean.length ? clean : null);
  }
  return clean;
}

export function writeOutbox(items: OutboxItem[]): void {
  writeJsonKey(OUTBOX_KEY, items.length ? items : null);
}

export function getOutboxOwner(items: OutboxItem[]): OutboxOwner | null {
  for (const item of items) {
    if (ownerKey(item.owner)) return item.owner;
  }
  return null;
}

export function withOutboxLock<T>(work: () => Promise<T>): Promise<T> {
  if (
    typeof window !== 'undefined' &&
    window.navigator &&
    window.navigator.locks &&
    typeof window.navigator.locks.request === 'function'
  ) {
    return window.navigator.locks.request('diffusion-outbox', () => work()) as unknown as Promise<T>;
  }
  return Promise.resolve().then(work);
}

export function applyLocalOp(
  states: Record<string, ActivityState>,
  local: OutboxLocalOp,
): void {
  const k = stateKey(local.code, local.lesson, local.activity);
  if (local.type === 'delete') {
    delete states[k];
  } else if (local.type === 'set') {
    const stCopy = cloneJson(local.state) as ActivityState & { score?: unknown; total?: unknown };
    delete stCopy.score;
    delete stCopy.total;
    states[k] = stCopy;
  } else if (local.type === 'review') {
    const st = states[k];
    if (!st) return;
    delete st.feedback;
    delete st.teacherScore;
    delete st.teacherConfirmed;
    delete st.reviewedAt;
    if (local.review.feedback != null) st.feedback = local.review.feedback;
    if (local.review.teacherScore != null) st.teacherScore = local.review.teacherScore;
    if (local.review.teacherConfirmed != null) {
      st.teacherConfirmed = local.review.teacherConfirmed;
    }
    if (local.review.reviewedAt) st.reviewedAt = local.review.reviewedAt;
  }
}

/* ---------- Rascunhos & Visita à Lição ---------- */
export interface DraftState {
  vals: string[];
  checks: boolean[];
}

export function getDraftKey(lessonCode: string, studentCode: string, activityId: string): string {
  return studentCode ? `diffusion_v2_draft_${lessonCode}_${studentCode}_${activityId}` : '';
}

export function loadDraftState(
  lessonCode: string,
  studentCode: string,
  activityId: string,
): DraftState | null {
  const k = getDraftKey(lessonCode, studentCode, activityId);
  if (!k) return null;
  return readJsonKey<DraftState | null>(k, null);
}

export function saveDraftState(
  lessonCode: string,
  studentCode: string,
  activityId: string,
  draft: DraftState,
): void {
  const k = getDraftKey(lessonCode, studentCode, activityId);
  if (!k) return;
  writeJsonKey(k, draft);
}

export function removeDraftState(
  lessonCode: string,
  studentCode: string,
  activityId: string,
): void {
  const k = getDraftKey(lessonCode, studentCode, activityId);
  if (!k) return;
  writeJsonKey(k, null);
}

export function getVisitedKey(lessonCode: string, studentCode: string): string {
  return studentCode ? `diffusion_v2_visited_${lessonCode}_${studentCode}` : '';
}

export function isLessonVisited(lessonCode: string, studentCode: string): boolean {
  const k = getVisitedKey(lessonCode, studentCode);
  if (!k) return false;
  try {
    return localStorage.getItem(k) === '1';
  } catch {
    return false;
  }
}

export function markLessonVisited(lessonCode: string, studentCode: string): void {
  const k = getVisitedKey(lessonCode, studentCode);
  if (!k) return;
  try {
    localStorage.setItem(k, '1');
  } catch {
    // ignore
  }
}

/* ---------- Modo de teste local (Unidades simuladas) ---------- */
export function isDevTestEnv(): boolean {
  if (import.meta.env.DEV) return true;
  if (typeof window === 'undefined') return false;
  const p = window.location.protocol;
  const h = window.location.hostname;
  return p === 'file:' || h === 'localhost' || h === '127.0.0.1';
}

export function loadDevCompletedUnits(): Record<string, boolean> {
  if (!isDevTestEnv()) return {};
  const raw = readJsonKey<Record<string, boolean>>(DEV_UNITS_KEY, {});
  return raw && typeof raw === 'object' ? raw : {};
}

export function saveDevCompletedUnits(map: Record<string, boolean>): void {
  if (!isDevTestEnv()) return;
  const hasAny = Object.keys(map).some((k) => map[k]);
  writeJsonKey(DEV_UNITS_KEY, hasAny ? map : null);
}
