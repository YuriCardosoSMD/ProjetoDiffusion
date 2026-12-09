import { useState, type FormEvent } from 'react';
import { Lock } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/layout';
import { TeacherPageHeader } from '@/components/teacher/TeacherPageHeader';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  PasswordInput,
} from '@/components/ui';
import { useApp } from '@/contexts/useApp';
import { PASSWORD_MAX_LEN, validatePasswordInput } from '@/lib/validation';
import { friendlyDbError } from '@/services/supabase';

export function TeacherAccountPage() {
  const {
    session,
    syncStatus,
    pendingOpsCount,
    logout,
    changeTeacherPassword,
  } = useApp();

  const [curPwd, setCurPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [pwdError, setPwdError] = useState('');
  const [pwdBusy, setPwdBusy] = useState(false);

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
      <div className="mx-auto flex max-w-xl flex-col gap-6">
        <TeacherPageHeader
          title="Minha conta"
          subtitle={`${session?.name ?? ''} • ${session?.email ?? ''}`}
          backTo="/professor"
          backLabel="Voltar ao painel"
        />

        <div className="grid grid-cols-1 gap-6">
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

        </div>
      </div>
    </AppShell>
  );
}
