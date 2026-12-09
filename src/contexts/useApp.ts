import { createContext, useContext } from 'react';
import type {
  ActivityState,
  OutboxOwner,
  SessionUser,
  Student,
  SyncStatus,
  TeacherReviewPayload,
  UnitStatusInfo,
} from '@/types';

/*
 * Contexto e hooks ficam fora de AppContext.tsx para que aquele arquivo
 * exporte só o componente <AppProvider> (exigência do Fast Refresh do Vite).
 */

export interface AppContextValue {
  booting: boolean;
  session: SessionUser | null;
  students: Record<string, Student>;
  states: Record<string, ActivityState>;
  syncStatus: SyncStatus;
  pendingOpsCount: number;
  pausedOwner: OutboxOwner | null;
  devCompletedUnits: Record<string, boolean>;
  alert: (msg: string, title?: string) => Promise<void>;
  confirm: (msg: string, title?: string, danger?: boolean) => Promise<boolean>;
  loginStudent: (code: string, pin: string) => Promise<void>;
  loginTeacher: (email: string, password: string) => Promise<void>;
  signupTeacher: (
    name: string,
    email: string,
    password: string,
    invite: string,
  ) => Promise<string>;
  resetTeacherPassword: (
    email: string,
    recoveryKey: string,
    newPassword: string,
  ) => Promise<string>;
  logout: () => Promise<boolean>;
  refreshSession: (minIntervalMs?: number) => Promise<boolean>;
  saveStudentActivity: (
    lessonCode: string,
    activityId: string,
    state: ActivityState,
  ) => void;
  /** "Verificar (prática)" no servidor: uso único, exige conexão. */
  checkStudentActivity: (
    lessonCode: string,
    activityId: string,
    vals: string[],
  ) => Promise<{ score: number; total: number }>;
  getActivityState: (lessonCode: string, activityId: string) => ActivityState | null;
  countCompletedInLesson: (lessonCode: string) => { done: number; total: number };
  getUnitsStatus: () => UnitStatusInfo[];
  isUnitAccessible: (unitNum: number) => boolean;
  toggleDevUnit: (unitNum: number) => void;
  clearDevUnits: () => void;
  isDevMode: boolean;
  createStudent: (name: string, email?: string) => Promise<{ student: Student; pin: string }>;
  resetStudentPin: (code: string) => Promise<string>;
  reviewStudentActivity: (
    code: string,
    lessonCode: string,
    activityId: string,
    review: TeacherReviewPayload,
    onOffline?: () => void,
  ) => Promise<void>;
  reopenStudentActivity: (
    code: string,
    lessonCode: string,
    activityId: string,
  ) => Promise<void>;
  resetStudentLesson: (code: string, lessonCode: string) => Promise<{ arquivadas: number }>;
  changeTeacherPassword: (current: string, next: string) => Promise<void>;
  generateNewRecoveryKey: (password: string) => Promise<string>;
  refreshTeacherData: (force?: boolean) => Promise<boolean>;
}

export const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp deve ser usado dentro de <AppProvider>.');
  return ctx;
}

export function useDialog() {
  const { alert, confirm } = useApp();
  return { alert, confirm };
}
