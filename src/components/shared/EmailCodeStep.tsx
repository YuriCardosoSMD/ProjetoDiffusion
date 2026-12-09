import { useEffect, useState, type ReactNode } from 'react';
import { MailCheck } from 'lucide-react';
import { Button, Input } from '@/components/ui';
import { normalizeEmailCode } from '@/lib/validation';

/** Intervalo mínimo entre envios de código (padrão do Supabase Auth: 60 s). */
const RESEND_COOLDOWN_S = 60;

interface EmailCodeStepProps {
  email: string;
  code: string;
  onCodeChange: (code: string) => void;
  onResend: () => Promise<void>;
  onChangeEmail: () => void;
  busy: boolean;
  /** Campos extras exibidos abaixo do código (ex.: nova senha). */
  children?: ReactNode;
}

/** Bloco "digite o código que enviamos para seu e-mail" com reenvio. */
export function EmailCodeStep({
  email,
  code,
  onCodeChange,
  onResend,
  onChangeEmail,
  busy,
  children,
}: EmailCodeStepProps) {
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_S);
  const [resending, setResending] = useState(false);
  const [resendMsg, setResendMsg] = useState('');

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(t);
  }, [cooldown]);

  const handleResend = async () => {
    setResending(true);
    setResendMsg('');
    try {
      await onResend();
      setCooldown(RESEND_COOLDOWN_S);
      setResendMsg('Novo código enviado.');
    } catch {
      // A página mostra o erro; aqui só liberamos o botão.
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start gap-2.5 rounded-lg border border-blue-200 bg-blue-50/60 p-3 text-sm text-slate-800">
        <MailCheck className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-accent)]" aria-hidden="true" />
        <p>
          Enviamos um código para <strong className="break-all">{email}</strong>. Confira também a
          caixa de spam. O código vale por tempo limitado.
        </p>
      </div>

      <Input
        label="Código recebido por e-mail"
        placeholder="000000"
        value={code}
        onChange={(e) => onCodeChange(normalizeEmailCode(e.target.value))}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={10}
        disabled={busy}
        className="font-mono tracking-[0.3em]"
      />

      {children}

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <button
          type="button"
          onClick={onChangeEmail}
          disabled={busy}
          className="font-semibold text-[var(--color-accent)] hover:underline disabled:opacity-50 cursor-pointer"
        >
          Usar outro e-mail
        </button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => void handleResend()}
          disabled={busy || cooldown > 0}
          loading={resending}
        >
          {cooldown > 0 ? `Reenviar código em ${cooldown}s` : 'Reenviar código'}
        </Button>
      </div>

      {resendMsg && (
        <p role="status" className="text-xs font-semibold text-green-700">
          {resendMsg}
        </p>
      )}
    </div>
  );
}
