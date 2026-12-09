import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, KeyRound } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/layout';
import { EmailCodeStep } from '@/components/shared/EmailCodeStep';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  Input,
  PasswordInput,
} from '@/components/ui';
import { useApp } from '@/contexts/useApp';
import {
  EMAIL_MAX_LEN,
  isValidEmailCode,
  PASSWORD_MAX_LEN,
  validateEmailInput,
  validatePasswordInput,
} from '@/lib/validation';
import { friendlyDbError } from '@/services/supabase';

type Step = 'email' | 'code';

export function RecoverPasswordPage() {
  const navigate = useNavigate();
  const { sendTeacherEmailCode, resetTeacherPassword } = useApp();

  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Passo 1: envia o código para o e-mail
  const handleSendCode = async (e: FormEvent) => {
    e.preventDefault();
    const emailRes = validateEmailInput(email, false);
    if (emailRes.error) return setError(emailRes.error);

    setError('');
    setBusy(true);
    try {
      await sendTeacherEmailCode(emailRes.value);
      setEmail(emailRes.value);
      setCode('');
      setStep('code');
    } catch (err) {
      setError(friendlyDbError(err));
    } finally {
      setBusy(false);
    }
  };

  // Passo 2: confirma o código e grava a nova senha
  const handleReset = async (e: FormEvent) => {
    e.preventDefault();
    if (!isValidEmailCode(code)) return setError('Digite o código de 6 dígitos enviado por e-mail.');
    const pwdErr = validatePasswordInput(newPassword, true, 'Informe a nova senha.');
    if (pwdErr) return setError(pwdErr);
    if (newPassword !== confirmPwd) return setError('A confirmação da nova senha não confere.');

    setError('');
    setBusy(true);
    try {
      await resetTeacherPassword(email, code, newPassword);
      toast.success('Senha redefinida com sucesso!');
      navigate('/professor', { replace: true });
    } catch (err) {
      if ((err as Error)?.message !== 'CANCELLED') setError(friendlyDbError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async () => {
    setError('');
    try {
      await sendTeacherEmailCode(email);
    } catch (err) {
      setError(friendlyDbError(err));
      throw err;
    }
  };

  return (
    <AppShell bare>
      <div className="mx-auto flex max-w-lg flex-col gap-5 py-4 sm:py-8">
        <div>
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--color-accent)] hover:underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Voltar ao login
          </Link>
        </div>

        <Card className="border-t-4 border-t-[var(--color-primary)]">
          <CardHeader className="border-b border-[var(--color-border)] pb-4">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-[var(--color-primary)]">
                <KeyRound className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h1 tabIndex={-1} className="text-xl font-bold text-[var(--color-primary)]">
                  Redefinir senha do professor
                </h1>
                <p className="text-xs text-slate-500">
                  {step === 'email'
                    ? 'Informe seu e-mail. Enviaremos um código temporário.'
                    : 'Passo 2 de 2: digite o código e a nova senha'}
                </p>
              </div>
            </div>
          </CardHeader>

          <CardContent className="pt-5">
            {step === 'email' ? (
              <form onSubmit={(e) => void handleSendCode(e)} className="flex flex-col gap-4" noValidate>
                <Input
                  label="E-mail cadastrado"
                  type="email"
                  placeholder="professor@escola.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  maxLength={EMAIL_MAX_LEN}
                  disabled={busy}
                />

                {error && (
                  <p role="alert" className="text-xs font-semibold text-[var(--color-bad)]">
                    {error}
                  </p>
                )}

                <Button type="submit" loading={busy} className="mt-1 w-full">
                  Enviar código
                </Button>
              </form>
            ) : (
              <form onSubmit={(e) => void handleReset(e)} className="flex flex-col gap-4" noValidate>
                <EmailCodeStep
                  email={email}
                  code={code}
                  onCodeChange={setCode}
                  onResend={handleResend}
                  onChangeEmail={() => {
                    setError('');
                    setStep('email');
                  }}
                  busy={busy}
                >
                  <PasswordInput
                    label="Nova senha (6 a 72 caracteres)"
                    placeholder="Digite a nova senha"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    autoComplete="new-password"
                    maxLength={PASSWORD_MAX_LEN}
                    disabled={busy}
                  />

                  <PasswordInput
                    label="Confirmar nova senha"
                    placeholder="Repita a nova senha"
                    value={confirmPwd}
                    onChange={(e) => setConfirmPwd(e.target.value)}
                    autoComplete="new-password"
                    maxLength={PASSWORD_MAX_LEN}
                    disabled={busy}
                  />
                </EmailCodeStep>

                {error && (
                  <p role="alert" className="text-xs font-semibold text-[var(--color-bad)]">
                    {error}
                  </p>
                )}

                <Button type="submit" loading={busy} className="w-full">
                  Redefinir senha
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
