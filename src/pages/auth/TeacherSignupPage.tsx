import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, UserPlus } from 'lucide-react';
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
  NAME_MAX_LEN,
  PASSWORD_MAX_LEN,
  validateEmailInput,
  validateNameInput,
  validatePasswordInput,
} from '@/lib/validation';
import { errorHas, friendlyDbError } from '@/services/supabase';

type Step = 'form' | 'code';

export function TeacherSignupPage() {
  const navigate = useNavigate();
  const { sendTeacherEmailCode, signupTeacher } = useApp();

  const [step, setStep] = useState<Step>('form');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Passo 1: valida os dados e envia o código
  const handleSendCode = async (e: FormEvent) => {
    e.preventDefault();
    const nameRes = validateNameInput(name, 'Informe seu nome completo.');
    if (nameRes.error) return setError(nameRes.error);
    const emailRes = validateEmailInput(email, false);
    if (emailRes.error) return setError(emailRes.error);
    const pwdErr = validatePasswordInput(password, true, 'Crie uma senha.');
    if (pwdErr) return setError(pwdErr);
    if (password !== confirmPwd) return setError('A confirmação de senha não confere.');

    setError('');
    setBusy(true);
    try {
      await sendTeacherEmailCode(emailRes.value);
      setName(nameRes.value);
      setEmail(emailRes.value);
      setCode('');
      setStep('code');
    } catch (err) {
      setError(friendlyDbError(err));
    } finally {
      setBusy(false);
    }
  };

  // Passo 2: confirma o código e cria a conta
  const handleConfirm = async (e: FormEvent) => {
    e.preventDefault();
    if (!isValidEmailCode(code)) return setError('Digite o código de 6 dígitos enviado por e-mail.');

    setError('');
    setBusy(true);
    try {
      await signupTeacher(name, email, password, code);
      navigate('/professor', { replace: true });
    } catch (err) {
      if ((err as Error)?.message === 'CANCELLED') return;
      setError(friendlyDbError(err));
      if (errorHas(err, 'EMAIL_EM_USO')) {
        setError('Já existe uma conta de professor com este e-mail. Use "Esqueci minha senha" no login.');
      }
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
                <UserPlus className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h1 tabIndex={-1} className="text-xl font-bold text-[var(--color-primary)]">
                  Criar conta de professor
                </h1>
                <p className="text-xs text-slate-500">
                  {step === 'form'
                    ? 'Preencha seus dados. Enviaremos um código para confirmar seu e-mail.'
                    : 'Passo 2 de 2: confirme seu e-mail'}
                </p>
              </div>
            </div>
          </CardHeader>

          <CardContent className="pt-5">
            {step === 'form' ? (
              <form onSubmit={(e) => void handleSendCode(e)} className="flex flex-col gap-4" noValidate>
                <Input
                  label="Nome completo"
                  placeholder="Seu nome"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoComplete="name"
                  maxLength={NAME_MAX_LEN}
                  disabled={busy}
                />

                <Input
                  label="E-mail"
                  type="email"
                  placeholder="professor@escola.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  maxLength={EMAIL_MAX_LEN}
                  disabled={busy}
                />

                <PasswordInput
                  label="Senha (6 a 72 caracteres)"
                  placeholder="Crie uma senha"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  maxLength={PASSWORD_MAX_LEN}
                  disabled={busy}
                />

                <PasswordInput
                  label="Confirmar senha"
                  placeholder="Repita a senha"
                  value={confirmPwd}
                  onChange={(e) => setConfirmPwd(e.target.value)}
                  autoComplete="new-password"
                  maxLength={PASSWORD_MAX_LEN}
                  disabled={busy}
                />

                {error && (
                  <p role="alert" className="text-xs font-semibold text-[var(--color-bad)]">
                    {error}
                  </p>
                )}

                <Button type="submit" loading={busy} className="mt-1 w-full">
                  Enviar código de confirmação
                </Button>
              </form>
            ) : (
              <form onSubmit={(e) => void handleConfirm(e)} className="flex flex-col gap-4" noValidate>
                <EmailCodeStep
                  email={email}
                  code={code}
                  onCodeChange={setCode}
                  onResend={handleResend}
                  onChangeEmail={() => {
                    setError('');
                    setStep('form');
                  }}
                  busy={busy}
                />

                {error && (
                  <p role="alert" className="text-xs font-semibold text-[var(--color-bad)]">
                    {error}
                  </p>
                )}

                <Button type="submit" loading={busy} className="w-full">
                  Confirmar e criar conta
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
