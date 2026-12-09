import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Dialog } from '@/components/ui';
import { courseManifest } from '@/data/lessons';
import { UNITS_META } from '@/data/units';
import {
  applyLocalOp,
  buildOwner,
  CACHE_KEY,
  cloneJson,
  formatOwner,
  getOutboxOwner,
  isDevTestEnv,
  loadDevCompletedUnits,
  migrateLegacyStorage,
  newOpId,
  OUTBOX_KEY,
  ownerKey,
  readJsonKey,
  readOutbox,
  sameOwner,
  saveDevCompletedUnits,
  SESSION_KEY,
  stateKey,
  TEACHER_REVIEW_FIELDS,
  withOutboxLock,
  writeJsonKey,
  writeOutbox,
} from '@/services/outbox';
import {
  dbRpc,
  errorHas,
  friendlyDbError,
  isServerError,
  isTransientError,
  rpcCreateStudent,
  rpcGetSessionData,
  rpcLogout,
  rpcResetStudentPin,
  rpcStudentLogin,
  rpcTeacherChangePassword,
  rpcTeacherLogin,
  rpcTeacherNewRecoveryKey,
  rpcTeacherResetPassword,
  rpcTeacherResetStudentLesson,
  rpcTeacherSignup,
  type DbErrorLike,
  type SessionDataResponse,
} from '@/services/supabase';
import type {
  ActivityState,
  OutboxItem,
  OutboxLocalOp,
  OutboxOwner,
  SessionUser,
  Student,
  SyncStatus,
  TeacherReviewPayload,
  UnitStatusInfo,
} from '@/types';

interface DialogRequest {
  variant: 'alert' | 'confirm';
  title: string;
  description: string;
  danger?: boolean;
  resolve: (result: boolean) => void;
}

interface CacheShape {
  students?: Record<string, Student>;
  states?: Record<string, ActivityState>;
}

interface AppContextValue {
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

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [booting, setBooting] = useState(true);
  const [session, setSessionState] = useState<SessionUser | null>(() =>
    readJsonKey<SessionUser | null>(SESSION_KEY, null),
  );
  const [students, setStudents] = useState<Record<string, Student>>({});
  const [states, setStates] = useState<Record<string, ActivityState>>({});
  const [outboxItems, setOutboxItems] = useState<OutboxItem[]>(() => readOutbox());
  const [outboxPaused, setOutboxPaused] = useState(false);
  const [outboxBusy, setOutboxBusy] = useState(false);
  const [syncIssue, setSyncIssue] = useState<'' | 'offline' | 'server'>('');
  const [devCompletedUnits, setDevCompletedUnits] = useState<Record<string, boolean>>(() =>
    loadDevCompletedUnits(),
  );
  const [dialogReq, setDialogReq] = useState<DialogRequest | null>(null);

  const sessionRef = useRef<SessionUser | null>(session);
  const studentsRef = useRef<Record<string, Student>>(students);
  const statesRef = useRef<Record<string, ActivityState>>(states);
  const outboxPausedRef = useRef(outboxPaused);
  const outboxBusyRef = useRef(outboxBusy);
  const needsServerReloadRef = useRef(false);
  const outboxLockPendingRef = useRef(false);
  const outboxRetryTimerRef = useRef<number | null>(null);
  const lastRefreshRef = useRef<number>(0);
  const waitersRef = useRef<
    Record<string, { resolve: () => void; reject: (e: unknown) => void; onOffline?: () => void }>
  >({});

  sessionRef.current = session;
  studentsRef.current = students;
  statesRef.current = states;
  outboxPausedRef.current = outboxPaused;
  outboxBusyRef.current = outboxBusy;

  const isDevMode = useMemo(() => isDevTestEnv(), []);

  const alert = useCallback((msg: string, title = 'Aviso'): Promise<void> => {
    return new Promise<void>((resolve) => {
      setDialogReq({
        variant: 'alert',
        title,
        description: msg,
        resolve: () => resolve(),
      });
    });
  }, []);

  const confirm = useCallback(
    (msg: string, title = 'Confirmação', danger = false): Promise<boolean> => {
      return new Promise<boolean>((resolve) => {
        setDialogReq({
          variant: 'confirm',
          title,
          description: msg,
          danger,
          resolve,
        });
      });
    },
    [],
  );

  const persistSession = useCallback((next: SessionUser | null) => {
    sessionRef.current = next;
    setSessionState(next);
    writeJsonKey(SESSION_KEY, next);
  }, []);

  const persistCache = useCallback(
    (nextStudents: Record<string, Student>, nextStates: Record<string, ActivityState>) => {
      writeJsonKey(CACHE_KEY, { students: nextStudents, states: nextStates });
    },
    [],
  );

  const applyServerPayload = useCallback(
    (data: SessionDataResponse, activeSession: SessionUser | null) => {
      const nextStudents: Record<string, Student> = {};
      const nextStates: Record<string, ActivityState> = {};

      (data.students ?? []).forEach((s) => {
        nextStudents[s.code] = {
          code: s.code,
          name: s.name,
          email: s.email ?? '',
          teacher: s.teacher_email,
          createdAt: s.created_at,
          hasPin: !!s.has_pin,
        };
      });

      (data.states ?? []).forEach((r) => {
        const st = cloneJson(r.state || ({} as ActivityState)) as ActivityState & {
          score?: unknown;
          total?: unknown;
        };
        delete st.score;
        delete st.total;
        nextStates[stateKey(r.code, r.lesson, r.activity)] = st;
      });

      const currentOutbox = readOutbox(activeSession);
      const sessOwner = buildOwner(activeSession);
      currentOutbox.forEach((op) => {
        if (op.local && (!ownerKey(op.owner) || sameOwner(op.owner, sessOwner))) {
          applyLocalOp(nextStates, op.local);
        }
      });

      studentsRef.current = nextStudents;
      statesRef.current = nextStates;
      setStudents(nextStudents);
      setStates(nextStates);
      setOutboxItems(currentOutbox);
      persistCache(nextStudents, nextStates);
    },
    [persistCache],
  );

  const clearLocalData = useCallback(() => {
    persistSession(null);
    studentsRef.current = {};
    statesRef.current = {};
    setStudents({});
    setStates({});
    setSyncIssue('');
    needsServerReloadRef.current = false;
    writeOutbox([]);
    setOutboxItems([]);
    writeJsonKey(CACHE_KEY, null);
  }, [persistSession]);

  const pauseForExpiredSession = useCallback(
    (fromBoot: boolean) => {
      const currentOutbox = readOutbox(sessionRef.current);
      setOutboxItems(currentOutbox);
      const count = currentOutbox.length;

      persistSession(null);
      studentsRef.current = {};
      statesRef.current = {};
      setStudents({});
      setStates({});
      setSyncIssue('');
      needsServerReloadRef.current = false;
      writeJsonKey(CACHE_KEY, null);

      if (outboxRetryTimerRef.current !== null) {
        window.clearTimeout(outboxRetryTimerRef.current);
        outboxRetryTimerRef.current = null;
      }

      if (!count) {
        outboxPausedRef.current = false;
        setOutboxPaused(false);
        return;
      }

      const alreadyPaused = outboxPausedRef.current;
      outboxPausedRef.current = true;
      setOutboxPaused(true);

      if (!fromBoot && !alreadyPaused) {
        void alert(
          `Sua sessão expirou. Entre novamente para enviar ${count} alteração(ões) pendente(s).`,
          'Sessão expirada',
        );
      }
    },
    [alert, persistSession],
  );

  const loadSessionFromServer = useCallback(
    async (token: string): Promise<SessionDataResponse> => {
      const data = await rpcGetSessionData(token);
      const nextSess: SessionUser = {
        token,
        role: data.role,
        email: data.teacher ? data.teacher.email : '',
        name: data.teacher ? data.teacher.name : data.student ? data.student.name : '',
        code: data.student ? data.student.code : '',
        hasRecovery: data.teacher ? !!data.teacher.has_recovery : false,
      };
      persistSession(nextSess);
      setSyncIssue('');
      needsServerReloadRef.current = false;
      outboxPausedRef.current = false;
      setOutboxPaused(false);
      applyServerPayload(data, nextSess);
      lastRefreshRef.current = Date.now();
      return data;
    },
    [applyServerPayload, persistSession],
  );

  const flushOutboxRef = useRef<() => void>(() => {});

  const drainOutboxLoop = useCallback(async (): Promise<void> => {
    if (outboxBusyRef.current) return;
    const currentOutbox = readOutbox(sessionRef.current);
    setOutboxItems(currentOutbox);

    if (!currentOutbox.length) {
      outboxPausedRef.current = false;
      setOutboxPaused(false);
      return;
    }

    const activeSess = sessionRef.current;
    if (outboxPausedRef.current || !activeSess || !activeSess.token) {
      if (!activeSess || !activeSess.token) {
        outboxPausedRef.current = true;
        setOutboxPaused(true);
      }
      Object.values(waitersRef.current).forEach((w) => {
        if (w.onOffline) {
          w.onOffline();
          w.onOffline = undefined;
        }
      });
      return;
    }

    const op = currentOutbox[0];
    const sessOwner = buildOwner(activeSess);
    if (ownerKey(op.owner) && !sameOwner(op.owner, sessOwner)) {
      outboxPausedRef.current = true;
      setOutboxPaused(true);
      Object.values(waitersRef.current).forEach((w) => {
        if (w.onOffline) {
          w.onOffline();
          w.onOffline = undefined;
        }
      });
      return;
    }

    outboxBusyRef.current = true;
    setOutboxBusy(true);

    const rpcArgs = cloneJson(op.args || {});
    rpcArgs.p_token = activeSess.token;

    try {
      await dbRpc(op.fn, rpcArgs);
      setSyncIssue('');
      const remaining = readOutbox(sessionRef.current).filter((x) => x.id !== op.id);
      writeOutbox(remaining);
      setOutboxItems(remaining);
      const w = waitersRef.current[op.id];
      if (w) {
        delete waitersRef.current[op.id];
        w.resolve();
      }
      outboxBusyRef.current = false;
      setOutboxBusy(false);

      if (remaining.length > 0) {
        await drainOutboxLoop();
        return;
      }

      outboxPausedRef.current = false;
      setOutboxPaused(false);
      if (needsServerReloadRef.current && sessionRef.current?.token) {
        try {
          await loadSessionFromServer(sessionRef.current.token);
        } catch {
          // ignore
        }
      }
    } catch (err) {
      outboxBusyRef.current = false;
      setOutboxBusy(false);

      if (errorHas(err, 'SESSAO_INVALIDA')) {
        pauseForExpiredSession(false);
        return;
      }

      if (!isTransientError(err)) {
        const remaining = readOutbox(sessionRef.current).filter((x) => x.id !== op.id);
        writeOutbox(remaining);
        setOutboxItems(remaining);
        const w = waitersRef.current[op.id];
        if (w) {
          delete waitersRef.current[op.id];
          w.reject(err);
        }
        void alert(
          `Não foi possível salvar uma alteração. ${friendlyDbError(err)}`,
          'Alteração recusada',
        );
        if (sessionRef.current?.token) {
          try {
            await loadSessionFromServer(sessionRef.current.token);
          } catch (loadErr) {
            if (errorHas(loadErr, 'SESSAO_INVALIDA')) {
              pauseForExpiredSession(false);
              return;
            }
          }
        }
        if (remaining.length > 0 && sessionRef.current?.token && !outboxPausedRef.current) {
          await drainOutboxLoop();
        }
        return;
      }

      const e = err as DbErrorLike | null;
      const isSrv = isServerError(err) || (e && typeof e.status === 'number' && e.status >= 500);
      setSyncIssue(isSrv ? 'server' : 'offline');
      Object.values(waitersRef.current).forEach((w) => {
        if (w.onOffline) {
          w.onOffline();
          w.onOffline = undefined;
        }
      });
      if (outboxRetryTimerRef.current !== null) {
        window.clearTimeout(outboxRetryTimerRef.current);
      }
      outboxRetryTimerRef.current = window.setTimeout(() => {
        flushOutboxRef.current();
      }, 15000);
    }
  }, [alert, loadSessionFromServer, pauseForExpiredSession]);

  const flushOutbox = useCallback(() => {
    if (outboxRetryTimerRef.current !== null) {
      window.clearTimeout(outboxRetryTimerRef.current);
      outboxRetryTimerRef.current = null;
    }
    const currentOutbox = readOutbox(sessionRef.current);
    setOutboxItems(currentOutbox);

    if (!currentOutbox.length) {
      outboxPausedRef.current = false;
      setOutboxPaused(false);
      if (needsServerReloadRef.current && sessionRef.current?.token && !outboxBusyRef.current) {
        void loadSessionFromServer(sessionRef.current.token).catch((err) => {
          if (errorHas(err, 'SESSAO_INVALIDA')) {
            pauseForExpiredSession(false);
            return;
          }
          const e = err as DbErrorLike | null;
          setSyncIssue(
            isServerError(err) || (e && typeof e.status === 'number' && e.status >= 500)
              ? 'server'
              : 'offline',
          );
          outboxRetryTimerRef.current = window.setTimeout(() => flushOutboxRef.current(), 15000);
        });
      }
      return;
    }

    if (outboxPausedRef.current || !sessionRef.current?.token) {
      if (!sessionRef.current?.token) {
        outboxPausedRef.current = true;
        setOutboxPaused(true);
      }
      return;
    }

    if (outboxLockPendingRef.current || outboxBusyRef.current) return;
    outboxLockPendingRef.current = true;

    void withOutboxLock(() => {
      outboxLockPendingRef.current = false;
      return drainOutboxLoop();
    }).catch(() => {
      outboxLockPendingRef.current = false;
      outboxBusyRef.current = false;
      setOutboxBusy(false);
    });
  }, [drainOutboxLoop, loadSessionFromServer, pauseForExpiredSession]);

  flushOutboxRef.current = flushOutbox;

  const enqueue = useCallback(
    (
      fn: string,
      args: Record<string, unknown>,
      local: OutboxLocalOp | null,
      onOffline?: () => void,
    ): Promise<void> => {
      const cleanArgs = cloneJson(args || {});
      delete cleanArgs.p_token;

      if (local) {
        const nextStates = { ...statesRef.current };
        applyLocalOp(nextStates, local);
        statesRef.current = nextStates;
        setStates(nextStates);
        persistCache(studentsRef.current, nextStates);
      }

      const id = newOpId();
      const promise = new Promise<void>((resolve, reject) => {
        waitersRef.current[id] = { resolve, reject, onOffline };
      });
      promise.catch(() => {});

      const list = readOutbox(sessionRef.current);
      list.push({
        id,
        fn,
        args: cleanArgs,
        owner: buildOwner(sessionRef.current),
        local,
      });
      writeOutbox(list);
      setOutboxItems(list);
      if (typeof window !== 'undefined' && window.navigator?.onLine === false && onOffline) {
        onOffline();
        waitersRef.current[id].onOffline = undefined;
      }
      flushOutbox();
      return promise;
    },
    [flushOutbox, persistCache],
  );

  // Boot inicial
  useEffect(() => {
    migrateLegacyStorage();
    let cancelled = false;

    const boot = async () => {
      const saved = readJsonKey<SessionUser | null>(SESSION_KEY, null);
      const initialOutbox = readOutbox(saved);
      setOutboxItems(initialOutbox);

      if (!saved || !saved.token) {
        if (initialOutbox.length > 0) {
          outboxPausedRef.current = true;
          setOutboxPaused(true);
        }
        if (!cancelled) setBooting(false);
        return;
      }

      sessionRef.current = saved;
      setSessionState(saved);

      try {
        await loadSessionFromServer(saved.token);
        if (!cancelled) flushOutbox();
      } catch (err) {
        if (cancelled) return;
        if (errorHas(err, 'SESSAO_INVALIDA')) {
          if (initialOutbox.length > 0) {
            pauseForExpiredSession(true);
          } else {
            clearLocalData();
          }
        } else {
          const cache = readJsonKey<CacheShape | null>(CACHE_KEY, null) ?? {};
          const cachedStudents = cache.students ?? {};
          const cachedStates = { ...(cache.states ?? {}) };
          const sessOwner = buildOwner(saved);
          initialOutbox.forEach((op) => {
            if (op.local && (!ownerKey(op.owner) || sameOwner(op.owner, sessOwner))) {
              applyLocalOp(cachedStates, op.local);
            }
          });
          studentsRef.current = cachedStudents;
          statesRef.current = cachedStates;
          setStudents(cachedStudents);
          setStates(cachedStates);
          needsServerReloadRef.current = true;
          const e = err as DbErrorLike | null;
          setSyncIssue(
            isServerError(err) || (e && typeof e.status === 'number' && e.status >= 500)
              ? 'server'
              : 'offline',
          );
          outboxRetryTimerRef.current = window.setTimeout(() => flushOutboxRef.current(), 15000);
        }
      } finally {
        if (!cancelled) setBooting(false);
      }
    };

    void boot();
    return () => {
      cancelled = true;
      if (outboxRetryTimerRef.current !== null) {
        window.clearTimeout(outboxRetryTimerRef.current);
      }
    };
  }, [clearLocalData, loadSessionFromServer, pauseForExpiredSession]);

  // Listeners online, visibilitychange e storage multi-aba
  useEffect(() => {
    const onOnline = () => flushOutbox();
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && sessionRef.current?.token) {
        flushOutbox();
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === OUTBOX_KEY || e.key === null) {
        const list = readOutbox(sessionRef.current);
        setOutboxItems(list);
        if (sessionRef.current?.token && !outboxPausedRef.current) {
          const remainingIds = new Set(list.map((i) => i.id));
          Object.keys(waitersRef.current).forEach((id) => {
            if (!remainingIds.has(id)) {
              waitersRef.current[id].resolve();
              delete waitersRef.current[id];
            }
          });
        }
        if (list.length > 0 && sessionRef.current?.token && !outboxPausedRef.current) {
          flushOutbox();
        }
      }

      if (e.key === CACHE_KEY || e.key === null) {
        const cache = readJsonKey<CacheShape | null>(CACHE_KEY, null) ?? {};
        const nextStudents = cache.students ?? {};
        const nextStates = { ...(cache.states ?? {}) };
        const list = readOutbox(sessionRef.current);
        const sessOwner = buildOwner(sessionRef.current);
        list.forEach((op) => {
          if (op.local && (!ownerKey(op.owner) || sameOwner(op.owner, sessOwner))) {
            applyLocalOp(nextStates, op.local);
          }
        });
        studentsRef.current = nextStudents;
        statesRef.current = nextStates;
        setStudents(nextStudents);
        setStates(nextStates);
      }

      if (e.key === SESSION_KEY || e.key === null) {
        const prevKey = ownerKey(buildOwner(sessionRef.current));
        const nextSess = readJsonKey<SessionUser | null>(SESSION_KEY, null);
        const nextKey = ownerKey(buildOwner(nextSess));
        sessionRef.current = nextSess;
        setSessionState(nextSess);
        const list = readOutbox(nextSess);
        setOutboxItems(list);

        if (!nextSess || !nextSess.token) {
          if (list.length > 0) {
            outboxPausedRef.current = true;
            setOutboxPaused(true);
          } else {
            outboxPausedRef.current = false;
            setOutboxPaused(false);
            studentsRef.current = {};
            statesRef.current = {};
            setStudents({});
            setStates({});
          }
        } else if (prevKey !== nextKey) {
          const cache = readJsonKey<CacheShape | null>(CACHE_KEY, null) ?? {};
          studentsRef.current = cache.students ?? {};
          statesRef.current = cache.states ?? {};
          setStudents(studentsRef.current);
          setStates(statesRef.current);
          outboxPausedRef.current = false;
          setOutboxPaused(false);
          setSyncIssue('');
          flushOutbox();
        } else {
          outboxPausedRef.current = false;
          setOutboxPaused(false);
          setSyncIssue('');
          flushOutbox();
        }
      }
    };

    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('storage', onStorage);
    };
  }, [flushOutbox]);

  const prepareAuthSwitch = useCallback(
    async (targetOwner: OutboxOwner): Promise<boolean> => {
      const list = readOutbox(sessionRef.current);
      setOutboxItems(list);

      if (sessionRef.current?.token) {
        if (!list.length) {
          const tok = sessionRef.current.token;
          clearLocalData();
          void rpcLogout(tok).catch(() => {});
          return true;
        }
        const ok = await confirm(
          `Ainda há ${list.length} alteração(ões) não enviada(s) ao servidor. Se sair agora, elas serão perdidas. Sair mesmo assim?`,
          'Pendências não enviadas',
          true,
        );
        if (!ok) return false;
        const tok = sessionRef.current.token;
        clearLocalData();
        void rpcLogout(tok).catch(() => {});
        return true;
      }

      if (list.length > 0) {
        const prevOwner = getOutboxOwner(list);
        if (sameOwner(prevOwner, targetOwner)) {
          return true;
        }
        const ok = await confirm(
          `Há ${list.length} alteração(ões) pendente(s) do usuário anterior (${formatOwner(prevOwner)}). Deseja descartar essas pendências?`,
          'Descartar pendências?',
          true,
        );
        if (!ok) return false;
        writeOutbox([]);
        setOutboxItems([]);
        return true;
      }

      return true;
    },
    [clearLocalData, confirm],
  );

  const loginStudent = useCallback(
    async (code: string, pin: string) => {
      const cleanCode = code.trim().toUpperCase();
      const ok = await prepareAuthSwitch({ role: 'student', code: cleanCode });
      if (!ok) return;
      const { token } = await rpcStudentLogin(cleanCode, pin.trim());
      await loadSessionFromServer(token);
      flushOutbox();
    },
    [flushOutbox, loadSessionFromServer, prepareAuthSwitch],
  );

  const loginTeacher = useCallback(
    async (email: string, password: string) => {
      const cleanEmail = email.trim().toLowerCase();
      const ok = await prepareAuthSwitch({ role: 'teacher', email: cleanEmail });
      if (!ok) return;
      const { token } = await rpcTeacherLogin(cleanEmail, password);
      await loadSessionFromServer(token);
      flushOutbox();
    },
    [flushOutbox, loadSessionFromServer, prepareAuthSwitch],
  );

  const signupTeacher = useCallback(
    async (name: string, email: string, password: string, invite: string): Promise<string> => {
      const cleanEmail = email.trim().toLowerCase();
      const ok = await prepareAuthSwitch({ role: 'teacher', email: cleanEmail });
      if (!ok) throw new Error('CANCELLED');
      const { token, recoveryKey } = await rpcTeacherSignup(name, cleanEmail, password, invite);
      await loadSessionFromServer(token);
      flushOutbox();
      return recoveryKey;
    },
    [flushOutbox, loadSessionFromServer, prepareAuthSwitch],
  );

  const resetTeacherPassword = useCallback(
    async (email: string, recoveryKey: string, newPassword: string): Promise<string> => {
      const cleanEmail = email.trim().toLowerCase();
      const ok = await prepareAuthSwitch({ role: 'teacher', email: cleanEmail });
      if (!ok) throw new Error('CANCELLED');
      const { token, recoveryKey: nextKey } = await rpcTeacherResetPassword(
        cleanEmail,
        recoveryKey,
        newPassword,
      );
      await loadSessionFromServer(token);
      flushOutbox();
      return nextKey;
    },
    [flushOutbox, loadSessionFromServer, prepareAuthSwitch],
  );

  const logout = useCallback(async (): Promise<boolean> => {
    const list = readOutbox(sessionRef.current);
    if (list.length > 0) {
      const ok = await confirm(
        `Ainda há ${list.length} alteração(ões) não enviada(s) ao servidor. Se sair agora, elas serão perdidas. Sair mesmo assim?`,
        'Sair da conta',
        true,
      );
      if (!ok) return false;
    }
    const tok = sessionRef.current?.token;
    clearLocalData();
    if (tok) void rpcLogout(tok).catch(() => {});
    return true;
  }, [clearLocalData, confirm]);

  const refreshSession = useCallback(
    async (minIntervalMs = 0): Promise<boolean> => {
      const list = readOutbox(sessionRef.current);
      if (!sessionRef.current?.token || list.length > 0) return false;
      if (Date.now() - lastRefreshRef.current < minIntervalMs) return false;
      const before = JSON.stringify([studentsRef.current, statesRef.current]);
      try {
        await loadSessionFromServer(sessionRef.current.token);
        return JSON.stringify([studentsRef.current, statesRef.current]) !== before;
      } catch (err) {
        if (errorHas(err, 'SESSAO_INVALIDA')) {
          pauseForExpiredSession(false);
        }
        return false;
      }
    },
    [loadSessionFromServer, pauseForExpiredSession],
  );

  const saveStudentActivity = useCallback(
    (lessonCode: string, activityId: string, state: ActivityState) => {
      const code = sessionRef.current?.role === 'student' ? sessionRef.current.code : '';
      if (!code) return;
      const old = statesRef.current[stateKey(code, lessonCode, activityId)];
      if (old?.done) return; // envio único

      const merged = cloneJson(state) as ActivityState & { score?: unknown; total?: unknown };
      delete merged.score;
      delete merged.total;
      TEACHER_REVIEW_FIELDS.forEach((f) => {
        delete merged[f];
      });
      if (old) {
        TEACHER_REVIEW_FIELDS.forEach((f) => {
          if (old[f] !== undefined) {
            (merged as unknown as Record<string, unknown>)[f] = old[f];
          }
        });
      }

      void enqueue(
        'aluno_salvar',
        { p_licao: lessonCode, p_atividade: activityId, p_estado: merged },
        { type: 'set', code, lesson: lessonCode, activity: activityId, state: merged },
      );
    },
    [enqueue],
  );

  const getActivityState = useCallback(
    (lessonCode: string, activityId: string): ActivityState | null => {
      const code = session?.role === 'student' ? session.code : '';
      if (!code) return null;
      return states[stateKey(code, lessonCode, activityId)] ?? null;
    },
    [session, states],
  );

  const countCompletedInLesson = useCallback(
    (lessonCode: string): { done: number; total: number } => {
      const lessonMeta = courseManifest.lessons.find((l) => l.code === lessonCode);
      const ids = lessonMeta?.activityIds ?? [];
      const code = session?.role === 'student' ? session.code : '';
      if (!code) return { done: 0, total: ids.length };
      let done = 0;
      for (const actId of ids) {
        if (states[stateKey(code, lessonCode, actId)]?.done) done++;
      }
      return { done, total: ids.length };
    },
    [session, states],
  );

  const getUnitsStatus = useCallback((): UnitStatusInfo[] => {
    const canSimulate = isDevMode && session?.role === 'student';
    const result: UnitStatusInfo[] = [];

    for (let i = 0; i < UNITS_META.length; i++) {
      const u = UNITS_META[i];
      let doneSum = 0;
      let totalSum = 0;
      for (const lc of u.lessons) {
        const c = countCompletedInLesson(lc);
        doneSum += c.done;
        totalSum += c.total;
      }
      const realDone = totalSum > 0 && doneSum === totalSum;
      const simulatedDone = canSimulate && !!devCompletedUnits[String(u.num)];
      const prevCompleted = i === 0 || result[i - 1].realDone || result[i - 1].simulatedDone;

      let status: UnitStatusInfo['status'] = 'locked';
      if (prevCompleted) {
        if (realDone || simulatedDone) status = 'done';
        else if (doneSum > 0) status = 'progress';
        else status = 'avail';
      }

      result.push({
        num: u.num,
        done: doneSum,
        total: totalSum,
        realDone,
        simulatedDone,
        status,
        accessible: prevCompleted,
      });
    }

    return result;
  }, [countCompletedInLesson, devCompletedUnits, isDevMode, session]);

  const isUnitAccessible = useCallback(
    (unitNum: number): boolean => {
      const found = getUnitsStatus().find((u) => u.num === unitNum);
      return !!found?.accessible;
    },
    [getUnitsStatus],
  );

  const toggleDevUnit = useCallback(
    (unitNum: number) => {
      if (!isDevMode || sessionRef.current?.role !== 'student') return;
      setDevCompletedUnits((prev) => {
        const next = { ...prev };
        const key = String(unitNum);
        if (next[key]) delete next[key];
        else next[key] = true;
        saveDevCompletedUnits(next);
        return next;
      });
    },
    [isDevMode],
  );

  const clearDevUnits = useCallback(() => {
    if (!isDevMode) return;
    setDevCompletedUnits({});
    saveDevCompletedUnits({});
  }, [isDevMode]);

  const withAuthErrorCheck = useCallback(
    async <T,>(promise: Promise<T>): Promise<T> => {
      try {
        return await promise;
      } catch (err) {
        if (errorHas(err, 'SESSAO_INVALIDA')) {
          pauseForExpiredSession(false);
        }
        throw err;
      }
    },
    [pauseForExpiredSession],
  );

  const createStudent = useCallback(
    async (name: string, email?: string): Promise<{ student: Student; pin: string }> => {
      const token = sessionRef.current?.token ?? '';
      const row = await withAuthErrorCheck(rpcCreateStudent(token, name, email || null));
      const newStudent: Student = {
        code: row.code,
        name: row.name,
        email: row.email ?? '',
        teacher: row.teacher_email,
        createdAt: row.created_at,
        hasPin: !!row.has_pin,
      };
      const nextStudents = { ...studentsRef.current, [newStudent.code]: newStudent };
      studentsRef.current = nextStudents;
      setStudents(nextStudents);
      persistCache(nextStudents, statesRef.current);
      return { student: newStudent, pin: row.pin };
    },
    [persistCache, withAuthErrorCheck],
  );

  const resetStudentPin = useCallback(
    async (code: string): Promise<string> => {
      const token = sessionRef.current?.token ?? '';
      const res = await withAuthErrorCheck(rpcResetStudentPin(token, code));
      if (studentsRef.current[code]) {
        const nextStudents = {
          ...studentsRef.current,
          [code]: { ...studentsRef.current[code], hasPin: true },
        };
        studentsRef.current = nextStudents;
        setStudents(nextStudents);
        persistCache(nextStudents, statesRef.current);
      }
      return res.pin;
    },
    [persistCache, withAuthErrorCheck],
  );

  const reviewStudentActivity = useCallback(
    (
      code: string,
      lessonCode: string,
      activityId: string,
      review: TeacherReviewPayload,
      onOffline?: () => void,
    ): Promise<void> => {
      return enqueue(
        'professor_corrigir',
        { p_codigo: code, p_licao: lessonCode, p_atividade: activityId, p_revisao: review },
        { type: 'review', code, lesson: lessonCode, activity: activityId, review },
        onOffline,
      );
    },
    [enqueue],
  );

  const reopenStudentActivity = useCallback(
    (code: string, lessonCode: string, activityId: string): Promise<void> => {
      return enqueue(
        'professor_reabrir',
        { p_codigo: code, p_licao: lessonCode, p_atividade: activityId },
        { type: 'delete', code, lesson: lessonCode, activity: activityId },
      );
    },
    [enqueue],
  );

  const resetStudentLesson = useCallback(
    async (code: string, lessonCode: string): Promise<{ arquivadas: number }> => {
      const token = sessionRef.current?.token ?? '';
      const res = (await withAuthErrorCheck(
        rpcTeacherResetStudentLesson(token, code, lessonCode),
      )) as { arquivadas?: number } | null;

      const prefix = `${code}|${lessonCode}|`;
      const nextStates = { ...statesRef.current };
      Object.keys(nextStates).forEach((k) => {
        if (k.startsWith(prefix)) delete nextStates[k];
      });
      statesRef.current = nextStates;
      setStates(nextStates);

      const remainingOutbox = readOutbox(sessionRef.current).filter(
        (op) => !(op.local && op.local.code === code && op.local.lesson === lessonCode),
      );
      writeOutbox(remainingOutbox);
      setOutboxItems(remainingOutbox);
      persistCache(studentsRef.current, nextStates);

      return { arquivadas: res?.arquivadas ?? 0 };
    },
    [persistCache, withAuthErrorCheck],
  );

  const changeTeacherPassword = useCallback(
    async (current: string, next: string): Promise<void> => {
      const token = sessionRef.current?.token ?? '';
      await withAuthErrorCheck(rpcTeacherChangePassword(token, current, next));
    },
    [withAuthErrorCheck],
  );

  const generateNewRecoveryKey = useCallback(
    async (password: string): Promise<string> => {
      const token = sessionRef.current?.token ?? '';
      const key = await withAuthErrorCheck(rpcTeacherNewRecoveryKey(token, password));
      if (sessionRef.current) {
        persistSession({ ...sessionRef.current, hasRecovery: true });
      }
      return key;
    },
    [persistSession, withAuthErrorCheck],
  );

  const refreshTeacherData = useCallback(
    async (force = false): Promise<boolean> => {
      flushOutbox();
      return refreshSession(force ? 0 : 10000);
    },
    [flushOutbox, refreshSession],
  );

  const syncStatus: SyncStatus = useMemo(() => {
    const n = outboxItems.length;
    if (outboxPaused && n > 0) return 'session_expired';
    if (outboxBusy) return 'saving';
    if (syncIssue === 'server') return 'server_error';
    if (syncIssue === 'offline' || n > 0) return 'offline';
    return session ? 'saved' : 'idle';
  }, [outboxBusy, outboxItems.length, outboxPaused, session, syncIssue]);

  const pausedOwner = useMemo(
    () => (outboxPaused ? getOutboxOwner(outboxItems) : null),
    [outboxItems, outboxPaused],
  );

  const value: AppContextValue = {
    booting,
    session,
    students,
    states,
    syncStatus,
    pendingOpsCount: outboxItems.length,
    pausedOwner,
    devCompletedUnits,
    alert,
    confirm,
    loginStudent,
    loginTeacher,
    signupTeacher,
    resetTeacherPassword,
    logout,
    refreshSession,
    saveStudentActivity,
    getActivityState,
    countCompletedInLesson,
    getUnitsStatus,
    isUnitAccessible,
    toggleDevUnit,
    clearDevUnits,
    isDevMode,
    createStudent,
    resetStudentPin,
    reviewStudentActivity,
    reopenStudentActivity,
    resetStudentLesson,
    changeTeacherPassword,
    generateNewRecoveryKey,
    refreshTeacherData,
  };

  return (
    <AppContext.Provider value={value}>
      {children}
      {dialogReq && (
        <Dialog
          open
          variant={dialogReq.variant}
          title={dialogReq.title}
          description={dialogReq.description}
          danger={dialogReq.danger}
          confirmLabel={dialogReq.variant === 'alert' ? 'Entendi' : 'Confirmar'}
          onClose={() => {
            const r = dialogReq.resolve;
            setDialogReq(null);
            r(false);
          }}
          onConfirm={() => {
            const r = dialogReq.resolve;
            setDialogReq(null);
            r(true);
          }}
        />
      )}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp deve ser usado dentro de <AppProvider>.');
  return ctx;
}

export function useDialog() {
  const { alert, confirm } = useApp();
  return { alert, confirm };
}
