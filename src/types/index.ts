export type Role = 'student' | 'teacher';

export type SyncStatus =
  | 'idle'
  | 'saved'
  | 'saving'
  | 'offline'
  | 'server_error'
  | 'session_expired';

export interface SessionUser {
  token: string;
  role: Role;
  name: string;
  code?: string;
  email?: string;
  hasRecovery?: boolean;
}

export interface Student {
  code: string;
  name: string;
  email?: string;
  teacher?: string;
  createdAt?: string;
  hasPin?: boolean;
}

export interface Teacher {
  name: string;
  email: string;
  has_recovery?: boolean;
}

export type Skill = 'reading' | 'writing' | 'speaking' | 'listening';

export type ActivityMode = 'graded' | 'open' | 'practice';

export interface ActivityState {
  vals?: string[];
  checks?: boolean[];
  done: boolean;
  checked?: boolean;
  submittedAt?: string;
  feedback?: string | null;
  teacherScore?: number | null;
  teacherConfirmed?: boolean;
  reviewedAt?: string | null;
}

export interface TeacherReviewPayload {
  feedback: string | null;
  teacherScore?: number | null;
  teacherConfirmed?: boolean;
  reviewedAt: string;
}

export interface OutboxOwner {
  role: Role;
  code?: string;
  email?: string;
}

export type OutboxLocalOp =
  | {
      type: 'set';
      code: string;
      lesson: string;
      activity: string;
      state: ActivityState;
    }
  | {
      type: 'review';
      code: string;
      lesson: string;
      activity: string;
      review: TeacherReviewPayload;
    }
  | {
      type: 'delete';
      code: string;
      lesson: string;
      activity: string;
    };

export interface OutboxItem {
  id: string;
  fn: string;
  args: Record<string, unknown>;
  owner: OutboxOwner | null;
  local: OutboxLocalOp | null;
}

export interface UnitStatusInfo {
  num: number;
  done: number;
  total: number;
  realDone: boolean;
  simulatedDone: boolean;
  status: 'done' | 'progress' | 'avail' | 'locked';
  accessible: boolean;
}

export interface UnitMeta {
  num: number;
  title: string;
  subtitle: string;
  lessons: string[];
}

export interface LessonMeta {
  code: string;
  unitNum: number;
  title: string;
  topics: string;
}

export * from './lesson';
