import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { unwrapResult, type DbErrorLike } from '@/services/supabase';

/*
 * Verificação de e-mail do professor por código (OTP) via Supabase Auth.
 *
 * O Supabase Auth só é usado para PROVAR a posse do e-mail:
 *   1. sendTeacherEmailCode → envia um código de 6 dígitos;
 *   2. verifyAndRun          → valida o código e, com o JWT recebido, chama a
 *                              RPC que cria a conta ou troca a senha;
 *   3. a sessão do Supabase Auth é descartada logo em seguida.
 * O login do Diffusion continua sendo o de sempre (tabela `professores`).
 *
 * Cliente separado do principal, só em memória, para não misturar o JWT do
 * Supabase Auth com as chamadas normais do app.
 */

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

let emailClient: SupabaseClient | null = null;

function getEmailClient(): SupabaseClient {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    throw { message: 'BANCO_NAO_CONFIGURADO', code: '' } satisfies DbErrorLike;
  }
  if (!emailClient) {
    emailClient = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storageKey: 'diffusion-email-auth',
      },
    });
  }
  return emailClient;
}

interface AuthErrorLike {
  code?: string;
  status?: number;
  message?: string;
}

/** Converte erros do Supabase Auth nas chaves que friendlyDbError entende. */
export function mapAuthError(err: unknown): DbErrorLike {
  const e = (err ?? {}) as AuthErrorLike;
  const code = String(e.code ?? '');
  const msg = String(e.message ?? '').toLowerCase();
  const status = typeof e.status === 'number' ? e.status : 0;

  const as = (message: string): DbErrorLike => ({ message, code: 'AUTH', status });

  if (code === 'email_address_invalid') return as('EMAIL_INVALIDO');
  if (code.startsWith('otp_') || msg.includes('token has expired') || msg.includes('token is invalid')) {
    return as('CODIGO_INVALIDO');
  }
  if (
    status === 429 ||
    code.startsWith('over_') ||
    msg.includes('rate limit') ||
    msg.includes('security purposes')
  ) {
    return as('LIMITE_EMAIL');
  }
  if (code === 'email_address_not_authorized' || code === 'signup_disabled' || status >= 500) {
    return as('EMAIL_NAO_ENVIADO');
  }
  if (!status && !code) {
    return { message: msg || 'network', code: '' }; // sem conexão
  }
  return as('EMAIL_NAO_ENVIADO');
}

/** Envia (ou reenvia) o código de 6 dígitos para o e-mail informado. */
export async function sendTeacherEmailCode(email: string): Promise<void> {
  const { error } = await getEmailClient().auth.signInWithOtp({
    email,
    options: { shouldCreateUser: true },
  });
  if (error) throw mapAuthError(error);
}

/** Valida o código e executa `fn` autenticado como dono do e-mail. */
async function verifyAndRun<T>(
  email: string,
  code: string,
  fn: (client: SupabaseClient) => Promise<T>,
): Promise<T> {
  const client = getEmailClient();
  const { error } = await client.auth.verifyOtp({ email, token: code, type: 'email' });
  if (error) throw mapAuthError(error);
  try {
    return await fn(client);
  } finally {
    // A sessão do Supabase Auth só servia para provar o e-mail.
    await client.auth.signOut().catch(() => {});
  }
}

interface TokenResponse {
  token?: string;
  error?: string;
}

async function callRpc(client: SupabaseClient, fn: string, args: Record<string, unknown>) {
  const res = await client.rpc(fn, args);
  if (res.error) throw res.error;
  return unwrapResult((res.data ?? {}) as TokenResponse).token ?? '';
}

/** Cria a conta de professor após validar o código. Retorna o token de sessão. */
export function signupTeacherWithCode(
  email: string,
  code: string,
  name: string,
  password: string,
): Promise<string> {
  return verifyAndRun(email, code, (client) =>
    callRpc(client, 'professor_cadastro_email', { p_nome: name, p_senha: password }),
  );
}

/** Troca a senha do professor após validar o código. Retorna o token de sessão. */
export function resetTeacherPasswordWithCode(
  email: string,
  code: string,
  newPassword: string,
): Promise<string> {
  return verifyAndRun(email, code, (client) =>
    callRpc(client, 'professor_redefinir_senha_email', { p_nova_senha: newPassword }),
  );
}
