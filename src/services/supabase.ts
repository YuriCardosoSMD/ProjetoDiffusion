import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  EMAIL_MAX_LEN,
  NAME_MAX_LEN,
  NAME_MIN_LEN,
  PASSWORD_MAX_LEN,
  PASSWORD_MIN_LEN,
} from '@/lib/validation';
import type {
  ActivityState,
  GabaritoData,
  GradingIndex,
  Role,
  TeacherReviewPayload,
} from '@/types';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

const supabaseClient: SupabaseClient | null =
  SUPABASE_URL && SUPABASE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;

export interface DbErrorLike {
  message?: string;
  code?: string;
  status?: number;
}

export function isServerError(err: unknown): boolean {
  const e = err as DbErrorLike | null;
  return !!(e && typeof e.code === 'string' && e.code.length > 0);
}

export function errorHas(err: unknown, token: string): boolean {
  const e = err as DbErrorLike | null;
  return !!(e && String(e.message ?? '').includes(token));
}

export function isTransientError(err: unknown): boolean {
  if (!err) return true;
  if (errorHas(err, 'BANCO_NAO_CONFIGURADO')) return true;
  const e = err as DbErrorLike;
  const status = typeof e.status === 'number' ? e.status : 0;
  if (status >= 500 || status === 429 || status === 408) return true;
  if (!isServerError(err)) return true;
  const c = String(e.code ?? '');
  if (c === '429' || c === 'over_request_rate_limit' || errorHas(err, 'rate limit')) {
    return true;
  }
  return /^08|^5[3478]|^XX/.test(c);
}

export function friendlyDbError(err: unknown): string {
  const e = (err as DbErrorLike | null) ?? {};
  const code = e.code ? String(e.code) : '';
  const status = typeof e.status === 'number' ? e.status : 0;

  if (
    status === 429 ||
    code === '429' ||
    code === 'over_request_rate_limit' ||
    errorHas(err, 'rate limit')
  ) {
    return 'Limite de tentativas atingido. Aguarde alguns minutos e tente novamente.';
  }
  if (code === '23505') {
    return 'Já existe um professor cadastrado com este e-mail.';
  }
  if (code === '23514' || errorHas(err, 'TEXTO_LONGO')) {
    return 'Um dos campos ultrapassou o limite máximo de caracteres permitido.';
  }

  const MSG: Record<string, string> = {
    LOGIN_INVALIDO: 'E-mail ou senha inválidos.',
    CODIGO_OU_PIN_INVALIDO: 'Código ou PIN incorretos. Confira com seu professor.',
    PIN_NAO_DEFINIDO: 'Este aluno ainda não tem PIN. Peça ao professor para gerar um.',
    MUITAS_TENTATIVAS: 'Muitas tentativas erradas. Aguarde 15 minutos e tente de novo.',
    EMAIL_EM_USO: 'Já existe um professor cadastrado com este e-mail.',
    EMAIL_INVALIDO: 'E-mail inválido.',
    SENHA_FRACA: `A senha precisa ter de ${PASSWORD_MIN_LEN} a ${PASSWORD_MAX_LEN} caracteres.`,
    SENHA_LONGA: `A senha não pode ultrapassar ${PASSWORD_MAX_LEN} caracteres.`,
    RECUPERACAO_INVALIDA: 'E-mail ou chave de recuperação incorretos.',
    SENHA_ATUAL_INCORRETA: 'Senha atual incorreta.',
    CONVITE_INVALIDO: 'Código de convite inválido ou já utilizado.',
    VERIFICACAO_JA_USADA: 'Você já usou a verificação desta atividade.',
    ATIVIDADE_JA_ENVIADA: 'Esta atividade já foi enviada.',
    GABARITO_NAO_ENCONTRADO:
      'O gabarito desta atividade não está disponível no servidor. Avise o professor.',
  };

  for (const key of Object.keys(MSG)) {
    if (errorHas(err, key)) return MSG[key];
  }

  if (errorHas(err, 'BANCO_NAO_CONFIGURADO')) {
    return 'Banco de dados indisponível: confira a configuração de ambiente e a conexão com a internet.';
  }
  if (errorHas(err, 'SESSAO_INVALIDA')) {
    return 'Sua sessão expirou. Entre novamente.';
  }
  if (errorHas(err, 'NOME_INVALIDO')) {
    return `O nome precisa ter entre ${NAME_MIN_LEN} e ${NAME_MAX_LEN} caracteres.`;
  }
  if (errorHas(err, 'NOTA_INVALIDA')) return 'Nota inválida.';
  if (errorHas(err, 'ALUNO_NAO_ENCONTRADO')) return 'Aluno não encontrado.';
  if (errorHas(err, 'ATIVIDADE_NAO_ENTREGUE')) return 'O aluno ainda não entregou esta atividade.';
  if (errorHas(err, 'LICAO_INVALIDA') || errorHas(err, 'ATIVIDADE_INVALIDA')) {
    return 'Assunto ou atividade inválidos.';
  }
  if (errorHas(err, 'ESTADO_GRANDE')) {
    return 'Os dados enviados ultrapassaram o limite máximo de tamanho.';
  }
  if (errorHas(err, 'ESTADO_INVALIDO') || errorHas(err, 'REVISAO_INVALIDA')) {
    return 'Os dados enviados estão em um formato inválido.';
  }
  if (!isServerError(err)) {
    return 'Sem conexão com o servidor. Verifique a internet e tente de novo.';
  }
  return 'Não foi possível concluir a operação no servidor. Tente novamente em instantes.';
}

export function unwrapResult<T extends { error?: string }>(data: T): T {
  if (data && data.error) {
    throw { message: data.error, code: 'APP' } satisfies DbErrorLike;
  }
  return data;
}

export async function dbRpc<T = unknown>(
  fn: string,
  args: Record<string, unknown>,
): Promise<T> {
  if (!supabaseClient) {
    throw { message: 'BANCO_NAO_CONFIGURADO', code: '' } satisfies DbErrorLike;
  }
  const res = await supabaseClient.rpc(fn, args);
  if (res.error) throw res.error;
  return res.data as T;
}

/* ---------- Tipos de resposta das RPCs ---------- */
export interface ServerStudentRow {
  code: string;
  name: string;
  email?: string | null;
  teacher_email?: string;
  created_at?: string;
  has_pin?: boolean;
}

export interface ServerStateRow {
  code: string;
  lesson: string;
  activity: string;
  state: ActivityState;
}

export interface SessionDataResponse {
  role: Role;
  teacher?: { email: string; name: string; has_recovery?: boolean } | null;
  student?: { code: string; name: string } | null;
  students?: ServerStudentRow[];
  states?: ServerStateRow[];
}

export interface AuthTokenResponse {
  token?: string;
  recovery_key?: string;
  error?: string;
}

export function rpcGetSessionData(token: string): Promise<SessionDataResponse> {
  return dbRpc<SessionDataResponse>('obter_dados_sessao', { p_token: token });
}

export async function rpcStudentLogin(code: string, pin: string): Promise<{ token: string }> {
  const res = unwrapResult(
    await dbRpc<AuthTokenResponse>('aluno_login', { p_codigo: code, p_pin: pin }),
  );
  return { token: res.token ?? '' };
}

export async function rpcTeacherLogin(
  email: string,
  password: string,
): Promise<{ token: string }> {
  const res = unwrapResult(
    await dbRpc<AuthTokenResponse>('professor_login', { p_email: email, p_senha: password }),
  );
  return { token: res.token ?? '' };
}

export async function rpcTeacherSignup(
  name: string,
  email: string,
  password: string,
  invite: string,
): Promise<{ token: string; recoveryKey: string }> {
  const res = unwrapResult(
    await dbRpc<AuthTokenResponse>('professor_cadastro', {
      p_nome: name,
      p_email: email,
      p_senha: password,
      p_convite: invite,
    }),
  );
  return { token: res.token ?? '', recoveryKey: res.recovery_key ?? '' };
}

export async function rpcTeacherResetPassword(
  email: string,
  recoveryKey: string,
  newPassword: string,
): Promise<{ token: string; recoveryKey: string }> {
  const res = unwrapResult(
    await dbRpc<AuthTokenResponse>('professor_redefinir_senha', {
      p_email: email,
      p_chave_recuperacao: recoveryKey,
      p_nova_senha: newPassword,
    }),
  );
  return { token: res.token ?? '', recoveryKey: res.recovery_key ?? '' };
}

export async function rpcTeacherChangePassword(
  token: string,
  current: string,
  next: string,
): Promise<void> {
  unwrapResult(
    await dbRpc<{ error?: string }>('professor_alterar_senha', {
      p_token: token,
      p_atual: current,
      p_nova: next,
    }),
  );
}

export async function rpcTeacherNewRecoveryKey(
  token: string,
  password: string,
): Promise<string> {
  const res = unwrapResult(
    await dbRpc<AuthTokenResponse>('professor_nova_chave_recuperacao', {
      p_token: token,
      p_senha: password,
    }),
  );
  return res.recovery_key ?? '';
}

export function rpcCreateStudent(
  token: string,
  name: string,
  email?: string | null,
): Promise<ServerStudentRow & { pin: string }> {
  return dbRpc<ServerStudentRow & { pin: string }>('criar_aluno', {
    p_token: token,
    p_nome: name,
    p_email: email || null,
  });
}

export function rpcResetStudentPin(
  token: string,
  code: string,
): Promise<{ pin: string }> {
  return dbRpc<{ pin: string }>('professor_redefinir_pin_aluno', {
    p_token: token,
    p_codigo: code,
  });
}

export function rpcStudentSave(
  token: string,
  lessonCode: string,
  activityId: string,
  state: ActivityState,
): Promise<unknown> {
  return dbRpc('aluno_salvar', {
    p_token: token,
    p_licao: lessonCode,
    p_atividade: activityId,
    p_estado: state,
  });
}

/** "Verificar (prática)": uso único; o servidor devolve só a contagem de acertos. */
export function rpcStudentCheck(
  token: string,
  lessonCode: string,
  activityId: string,
  vals: string[],
): Promise<{ score: number; total: number }> {
  return dbRpc<{ score: number; total: number }>('aluno_verificar', {
    p_token: token,
    p_licao: lessonCode,
    p_atividade: activityId,
    p_vals: vals,
  });
}

/** Índice de correção (com respostas) — somente sessão de professor. */
export async function rpcTeacherGradingIndex(token: string): Promise<GradingIndex> {
  const data = await dbRpc<GradingIndex | null>('professor_indice_correcao', { p_token: token });
  return data ?? {};
}

/** Gabarito consolidado do professor — somente sessão de professor. */
export function rpcTeacherGabaritos(token: string): Promise<GabaritoData | null> {
  return dbRpc<GabaritoData | null>('professor_gabaritos', { p_token: token });
}

export function rpcTeacherReview(
  token: string,
  code: string,
  lessonCode: string,
  activityId: string,
  review: TeacherReviewPayload,
): Promise<unknown> {
  return dbRpc('professor_corrigir', {
    p_token: token,
    p_codigo: code,
    p_licao: lessonCode,
    p_atividade: activityId,
    p_revisao: review,
  });
}

export function rpcTeacherReopen(
  token: string,
  code: string,
  lessonCode: string,
  activityId: string,
): Promise<unknown> {
  return dbRpc('professor_reabrir', {
    p_token: token,
    p_codigo: code,
    p_licao: lessonCode,
    p_atividade: activityId,
  });
}

export function rpcTeacherResetStudentLesson(
  token: string,
  code: string,
  lessonCode: string,
): Promise<unknown> {
  return dbRpc('professor_reiniciar_licao_aluno', {
    p_token: token,
    p_codigo: code,
    p_licao: lessonCode,
  });
}

export function rpcLogout(token: string): Promise<unknown> {
  return dbRpc('sair', { p_token: token });
}

export { EMAIL_MAX_LEN };
