import { useState, type FormEvent } from 'react';
import { KeyRound, Lock } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/layout';
import { CredentialCard } from '@/components/shared/CredentialCard';
import { TeacherPageHeader } from '@/components/teacher/TeacherPageHeader';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  PasswordInput,
} from '@/components/ui';
import { useApp, useDialog } from '@/contexts/AppContext';
import { PASSWORD_MAX_LEN, validatePasswordInput } from '@/lib/validation';
import { friendlyDbError } from '@/services/supabase';

export function TeacherAccountPage() {
  const {
    session,
    syncStatus,
    pendingOpsCount,
    logout,
    changeTeacherPassword,
    generateNewRecoveryKey,
  } = useApp();
  const { confirm } = useDialog();

  const [curPwd, setCurPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [pwdError, setPwdError] = useState('');
  const [pwdBusy, setPwdBusy] = useState(false);

  const [rkPwd, setRkPwd] = useState('');
  const [rkError, setRkError] = useState('');
  const [rkBusy, setRkBusy] = useState(false);
  const [newRecoveryKey, setNewRecoveryKey] = useState<string | null>(null);

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    const curErr = validatePasswordInput(curPwd, false, 'Informe a senha atual.');
    if (curErr) {
      setPwdError(curErr);
      return;
    }
    const newErr = validatePasswordInput(newPwd, true, 'Informe a nova senha.');
    if (newErr) {
      setPwdError(newErr);
      return;
    }
    if (newPwd !== confirmPwd) {
      setPwdError('A confirmação da nova senha não confere.');
      return;
    }

    setPwdError('');
    setPwdBusy(true);
    try {
      await changeTeacherPassword(curPwd, newPwd);
      setCurPwd('');
      setNewPwd('');
      setConfirmPwd('');
      toast.success('Senha alterada com sucesso!');
    } catch (err) {
      setPwdError(friendlyDbError(err));
    } finally {
      setPwdBusy(false);
    }
  };

  const handleNewRecoveryKey = async (e: FormEvent) => {
    e.preventDefault();
    const errPwd = validatePasswordInput(rkPwd, false, 'Informe sua senha atual para confirmar.');
    if (errPwd) {
      setRkError(errPwd);
      return;
    }

    if (session?.hasRecovery) {
      const ok = await confirm(
        'Gerar uma nova chave de recuperação? A chave anterior deixará de funcionar imediatamente.',
        'Gerar nova chave',
        true,
      );
      if (!ok) return;
    }

    setRkError('');
    setRkBusy(true);
    try {
      const key = await generateNewRecoveryKey(rkPwd);
      setRkPwd('');
      setNewRecoveryKey(key);
      toast.success('Nova chave de recuperação gerada.');
    } catch (err) {
      setRkError(friendlyDbError(err));
    } finally {
      setRkBusy(false);
    }
  };

  return (
    <AppShell
      user={session}
      syncStatus={syncStatus}
      pendingOpsCount={pendingOpsCount}
      breadcrumbs={[
        { label: 'Painel do Professor', to: '/professor' },
        { label: 'Minha conta' },
      ]}
      onLogout={() => void logout()}
    >
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <TeacherPageHeader
          title="Minha conta"
          subtitle={`${session?.name ?? ''} • ${session?.email ?? ''}`}
          backTo="/professor"
          backLabel="Voltar ao painel"
        />

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <Card>
            <CardHeader className="border-b border-[var(--color-border)] pb-3">
              <div className="flex items-center gap-2 text-[var(--color-primary)]">
                <Lock className="h-5 w-5" aria-hidden="true" />
                <h2 className="text-base font-bold">Trocar senha</h2>
              </div>
            </CardHeader>

            <CardContent className="pt-4">
              <form onSubmit={(e) => void handleChangePassword(e)} className="flex flex-col gap-3.5" noValidate>
                <PasswordInput
                  label="Senha atual"
                  value={curPwd}
                  onChange={(e) => setCurPwd(e.target.value)}
                  autoComplete="current-password"
                  maxLength={PASSWORD_MAX_LEN}
                  disabled={pwdBusy}
                />

                <PasswordInput
                  label="Nova senha (6 a 72 caracteres)"
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  autoComplete="new-password"
                  maxLength={PASSWORD_MAX_LEN}
                  disabled={pwdBusy}
                />

                <PasswordInput
                  label="Repita a nova senha"
                  value={confirmPwd}
                  onChange={(e) => setConfirmPwd(e.target.value)}
                  autoComplete="new-password"
                  maxLength={PASSWORD_MAX_LEN}
                  disabled={pwdBusy}
                />

                {pwdError && (
                  <p role="alert" className="text-xs font-semibold text-[var(--color-bad)]">
                    {pwdError}
                  </p>
                )}

                <Button type="submit" loading={pwdBusy} className="mt-1">
                  Salvar nova senha
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="border-b border-[var(--color-border)] pb-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[var(--color-primary)]">
                  <KeyRound className="h-5 w-5" aria-hidden="true" />
                  <h2 className="text-base font-bold">Chave de recuperação</h2>
                </div>
                <Badge variant={session?.hasRecovery ? 'done' : 'pending'}>
                  {session?.hasRecovery ? 'Ativa' : 'Não configurada'}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Permite redefinir sua senha em &ldquo;Esqueci minha senha&rdquo;. Ao gerar uma nova, a anterior deixa de funcionar.
              </p>
            </CardHeader>

            <CardContent className="pt-4 space-y-4">
              <form onSubmit={(e) => void handleNewRecoveryKey(e)} className="flex flex-col gap-3.5" noValidate>
                <PasswordInput
                  label="Confirme sua senha atual"
                  value={rkPwd}
                  onChange={(e) => setRkPwd(e.target.value)}
                  autoComplete="current-password"
                  maxLength={PASSWORD_MAX_LEN}
                  disabled={rkBusy}
                />

                {rkError && (
                  <p role="alert" className="text-xs font-semibold text-[var(--color-bad)]">
                    {rkError}
                  </p>
                )}

                <Button type="submit" variant="secondary" loading={rkBusy}>
                  {session?.hasRecovery ? 'Gerar nova chave' : 'Gerar chave de recuperação'}
                </Button>
              </form>

              {newRecoveryKey && (
                <CredentialCard
                  title="Nova chave de recuperação"
                  warning="Exibida uma única vez. Copie e guarde em local seguro; ao sair desta página ela não poderá ser consultada."
                  rows={[{ label: 'Chave', value: newRecoveryKey }]}
                />
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
