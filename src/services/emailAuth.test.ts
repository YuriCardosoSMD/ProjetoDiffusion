import { describe, expect, it } from 'vitest';
import { isValidEmailCode, normalizeEmailCode } from '@/lib/validation';
import { mapAuthError } from './emailAuth';

describe('código de e-mail', () => {
  it('mantém só dígitos e no máximo 10', () => {
    expect(normalizeEmailCode(' 12-34 56 ')).toBe('123456');
    expect(normalizeEmailCode('12345678901234')).toBe('1234567890');
    expect(normalizeEmailCode(undefined as unknown as string)).toBe('');
  });

  it.each([
    ['123456', true],
    ['1234567890', true],
    ['12345', false],
    ['12345a', false],
    ['', false],
  ])('isValidEmailCode(%s) = %s', (code, ok) => {
    expect(isValidEmailCode(code)).toBe(ok);
  });
});

describe('mapAuthError', () => {
  it('código expirado ou errado', () => {
    expect(mapAuthError({ code: 'otp_expired', status: 403 }).message).toBe('CODIGO_INVALIDO');
    expect(mapAuthError({ message: 'Token has expired or is invalid', status: 403 }).message).toBe(
      'CODIGO_INVALIDO',
    );
  });

  it('limite de envio', () => {
    expect(mapAuthError({ code: 'over_email_send_rate_limit', status: 429 }).message).toBe('LIMITE_EMAIL');
    expect(
      mapAuthError({ message: 'For security purposes, you can only request this after 42 seconds.', status: 429 })
        .message,
    ).toBe('LIMITE_EMAIL');
  });

  it('e-mail inválido não é confundido com código inválido', () => {
    expect(mapAuthError({ code: 'email_address_invalid', status: 400 }).message).toBe('EMAIL_INVALIDO');
  });

  it('SMTP padrão recusando o destinatário', () => {
    expect(mapAuthError({ code: 'email_address_not_authorized', status: 400 }).message).toBe(
      'EMAIL_NAO_ENVIADO',
    );
  });

  it('falha de rede vira erro sem code (tratado como "sem conexão")', () => {
    expect(mapAuthError({ message: 'Failed to fetch' }).code).toBe('');
  });
});
