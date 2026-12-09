import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, KeyRound } from 'lucide-react';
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
  PASSWORD_MAX_LEN,
  validateEmailInput,
  validatePasswordInput,
} from '@/lib/validation';
import { friendlyDbError } from '@/services/supabase';

export function RecoverPasswordPage() {
  const navigate = useNavigate();
  const { resetTeacherPassword } = useApp();

  const [email, setEmail] = useState('');
  const [recoveryKeyInput, setRecoveryKeyInput] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [nextRecoveryKey, setNextRecoveryKey] = useState<string | null>(null);
  const [ackSaved, setAckSaved] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const emailRes = validateEmailInput(email, false);
    if (emailRes.error) {
      setError(emailRes.error);
      return;
    }
    if (!recoveryKeyInput.trim()) {
      setError('Informe sua chave de recuperação.');
      return;
    }
    const pwdErr = validatePasswordInput(newPassword, true, 'Informe a nova senha.');
    if (pwdErr) {
      setError(pwdErr);
      return;
    }
    if (newPassword !== confirmPwd) {
      setError('A confirmação da nova senha não confere.');
      return;
    }

    setError('');
    setBusy(true);
    try {
      const nextKey = await resetTeacherPassword(
        emailRes.value,
        recoveryKeyInput.trim(),
        newPassword,
      );
      setNextRecoveryKey(nextKey || 'Consulte em Minha Conta');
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
                <KeyRound className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h1 tabIndex={-1} className="text-xl font-bold text-[var(--color-primary)]">
                  Redefinir senha do professor
                </h1>
                <p className="text-xs text-slate-500">
                  Use sua chave de recuperação para cadastrar uma nova senha
                </p>
              </div>
            </div>
          </CardHeader>

          <CardContent className="pt-5">
            {nextRecoveryKey === null ? (
              <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4" noValidate>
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

                <Input
                  label="Chave de recuperação"
                  placeholder="Cole sua chave de recuperação"
                  value={recoveryKeyInput}
                  onChange={(e) => setRecoveryKeyInput(e.target.value)}
                  maxLength={120}
                  disabled={busy}
                />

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

                {error && (
                  <p role="alert" className="text-xs font-semibold text-[var(--color-bad)]">
                    {error}
                  </p>
                )}

                <Button type="submit" loading={busy} className="mt-1 w-full">
                  Redefinir senha
                </Button>
              </form>
            ) : (
              <div className="flex flex-col gap-4">
                <CredentialCard
                  title="Nova chave de recuperação"
                  warning="Sua chave anterior foi substituída. Guarde esta nova chave em local seguro."
                  rows={[
                    { label: 'E-mail', value: email.trim().toLowerCase(), mono: false },
                    { label: 'Nova chave', value: nextRecoveryKey },
                  ]}
                />

                <label className="flex items-start gap-2.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-alt)] p-3 text-sm text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ackSaved}
                    onChange={(e) => setAckSaved(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[var(--color-accent)]"
                  />
                  <span>Guardei minha nova chave de recuperação em local seguro.</span>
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
