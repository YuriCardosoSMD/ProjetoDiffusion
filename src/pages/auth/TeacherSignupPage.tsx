import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, UserPlus } from 'lucide-react';
import { AppShell } from '@/components/layout';
import { CredentialCard } from '@/components/shared/CredentialCard';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  Input,
  PasswordInput,
} from '@/components/ui';
import { useApp } from '@/contexts/AppContext';
import {
  EMAIL_MAX_LEN,
  NAME_MAX_LEN,
  PASSWORD_MAX_LEN,
  validateEmailInput,
  validateNameInput,
  validatePasswordInput,
} from '@/lib/validation';
import { friendlyDbError } from '@/services/supabase';

export function TeacherSignupPage() {
  const navigate = useNavigate();
  const { signupTeacher } = useApp();

  const [invite, setInvite] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);
  const [ackSaved, setAckSaved] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!invite.trim()) {
      setError('Informe o código de convite.');
      return;
    }
    const nameRes = validateNameInput(name, 'Informe seu nome completo.');
    if (nameRes.error) {
      setError(nameRes.error);
      return;
    }
    const emailRes = validateEmailInput(email, false);
    if (emailRes.error) {
      setError(emailRes.error);
      return;
    }
    const pwdErr = validatePasswordInput(password, true, 'Crie uma senha.');
    if (pwdErr) {
      setError(pwdErr);
      return;
    }
    if (password !== confirmPwd) {
      setError('A confirmação de senha não confere.');
      return;
    }

    setError('');
    setBusy(true);
    try {
      const key = await signupTeacher(nameRes.value, emailRes.value, password, invite.trim());
      setRecoveryKey(key || 'Consulte em Minha Conta');
    } catch (err) {
      if ((err as Error)?.message !== 'CANCELLED') {
        setError(friendlyDbError(err));
      }
    } finally {
      setBusy(false);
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
                  Use o código de convite institucional para cadastrar seu acesso
                </p>
              </div>
            </div>
          </CardHeader>

          <CardContent className="pt-5">
            {recoveryKey === null ? (
              <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4" noValidate>
                <Input
                  label="Código de convite"
                  placeholder="Ex.: CONV-XXXX"
                  value={invite}
                  onChange={(e) => setInvite(e.target.value)}
                  disabled={busy}
                  maxLength={64}
                />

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
                  Criar conta
                </Button>
              </form>
            ) : (
              <div className="flex flex-col gap-4">
                <CredentialCard
                  title="Chave de recuperação gerada"
                  warning="Esta chave é exibida apenas uma vez. Ela permite redefinir sua senha caso você a esqueça."
                  rows={[
                    { label: 'E-mail', value: email.trim().toLowerCase(), mono: false },
                    { label: 'Chave de recuperação', value: recoveryKey },
                  ]}
                />

                <label className="flex items-start gap-2.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-alt)] p-3 text-sm text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ackSaved}
                    onChange={(e) => setAckSaved(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[var(--color-accent)]"
                  />
                  <span>Guardei minha chave de recuperação em local seguro.</span>
                </label>

                <Button
                  type="button"
                  disabled={!ackSaved}
                  onClick={() => navigate('/professor', { replace: true })}
                  className="w-full"
                >
                  Ir para o painel
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
