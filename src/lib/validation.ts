export const NAME_MIN_LEN = 2;
export const NAME_MAX_LEN = 100;
export const EMAIL_MAX_LEN = 254;
export const PASSWORD_MIN_LEN = 6;
export const PASSWORD_MAX_LEN = 72;
export const SEARCH_MAX_LEN = 100;
export const SHORT_ANSWER_MAX_LEN = 500;
export const OPEN_ANSWER_MAX_LEN = 10000;
export const FEEDBACK_MAX_LEN = 3000;

export function validateNameInput(
  rawName: string,
  emptyMsg = 'Informe o nome completo.',
): { value: string; error: string } {
  const clean = String(rawName || '').replace(/\s+/g, ' ').trim();
  if (!clean) return { value: '', error: emptyMsg };
  if (clean.length < NAME_MIN_LEN) {
    return {
      value: clean,
      error: `O nome precisa ter pelo menos ${NAME_MIN_LEN} caracteres.`,
    };
  }
  if (clean.length > NAME_MAX_LEN) {
    return {
      value: clean,
      error: `O nome pode ter no máximo ${NAME_MAX_LEN} caracteres.`,
    };
  }
  return { value: clean, error: '' };
}

export function validateEmailInput(
  rawEmail: string,
  isOptional = false,
): { value: string; error: string } {
  const clean = String(rawEmail || '').trim().toLowerCase();
  if (!clean) {
    return { value: '', error: isOptional ? '' : 'Informe o e-mail.' };
  }
  if (clean.length > EMAIL_MAX_LEN) {
    return {
      value: clean,
      error: `O e-mail pode ter no máximo ${EMAIL_MAX_LEN} caracteres.`,
    };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    return { value: clean, error: 'E-mail inválido.' };
  }
  return { value: clean, error: '' };
}

/** Nunca corta a senha em silêncio: bloqueia e avisa caso passe de 72 caracteres. */
export function validatePasswordInput(
  rawPwd: string,
  requireMin = false,
  emptyMsg = 'Informe a senha.',
): string {
  const pwd = String(rawPwd ?? '');
  if (!pwd) return emptyMsg;
  if (pwd.length > PASSWORD_MAX_LEN) {
    return `A senha não pode ultrapassar ${PASSWORD_MAX_LEN} caracteres.`;
  }
  if (requireMin && pwd.length < PASSWORD_MIN_LEN) {
    return `A senha precisa ter pelo menos ${PASSWORD_MIN_LEN} caracteres.`;
  }
  return '';
}

/** Mantém só dígitos do código enviado por e-mail (6 a 10, conforme o Supabase). */
export function normalizeEmailCode(raw: string): string {
  return String(raw ?? '').replace(/\D/g, '').slice(0, 10);
}

export function isValidEmailCode(code: string): boolean {
  return /^\d{6,10}$/.test(code);
}

export function formatCharNum(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export async function copyText(text: string): Promise<void> {
  if (typeof window !== 'undefined' && window.navigator.clipboard?.writeText) {
    await window.navigator.clipboard.writeText(text);
    return;
  }
  return new Promise<void>((resolve, reject) => {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.className = 'sr-only';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    document.body.removeChild(ta);
    if (ok) resolve();
    else reject(new Error('Clipboard unavailable'));
  });
}

export function prefersReducedMotion(): boolean {
  try {
    return !!(
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
  }
}
