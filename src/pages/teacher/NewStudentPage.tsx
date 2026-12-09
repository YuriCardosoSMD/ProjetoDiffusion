import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/layout';
import { CredentialCard } from '@/components/shared/CredentialCard';
import { TeacherPageHeader } from '@/components/teacher/TeacherPageHeader';
import { Button, Card, CardContent, CardHeader, Input } from '@/components/ui';
import { useApp, useDialog } from '@/contexts/AppContext';
import {
  EMAIL_MAX_LEN,
  NAME_MAX_LEN,
  validateEmailInput,
  validateNameInput,
} from '@/lib/validation';
import { friendlyDbError } from '@/services/supabase';
import { getStudentsOfTeacher, normalizeSearch } from '@/services/teacherProgress';
import type { Student } from '@/types';

export function NewStudentPage() {
  const {
    session,
    students,
    syncStatus,
    pendingOpsCount,
    logout,
    createStudent,
  } = useApp();
  const { confirm } = useDialog();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<{ student: Student; pin: string } | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const nameRes = validateNameInput(name, 'Informe o nome completo do aluno.');
    if (nameRes.error) {
      setError(nameRes.error);
      return;
    }
    const emailRes = validateEmailInput(email, true);
    if (emailRes.error) {
      setError(emailRes.error);
      return;
    }

    const existing = getStudentsOfTeacher(students, session?.email ?? '').find(
      (s) => normalizeSearch(s.name) === normalizeSearch(nameRes.value),
    );
    if (existing) {
      const ok = await confirm(
        `Já existe um aluno cadastrado com o nome "${existing.name}" (${existing.code}). Deseja cadastrar mesmo assim?`,
        'Nome duplicado',
      );
      if (!ok) return;
    }

    setError('');
    setBusy(true);
    try {
      const res = await createStudent(nameRes.value, emailRes.value || undefined);
      setCreated(res);
      setName('');
      setEmail('');
      toast.success(`Aluno ${res.student.name} cadastrado!`);
    } catch (err) {
      setError(friendlyDbError(err));
    } finally {
      setBusy(false);
    }
  };

  const siteUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/login` : '/login';

  return (
    <AppShell
      user={session}
      syncStatus={syncStatus}
      pendingOpsCount={pendingOpsCount}
      breadcrumbs={[
        { label: 'Painel do Professor', to: '/professor' },
        { label: 'Cadastrar aluno' },
      ]}
      onLogout={() => void logout()}
    >
      <div className="mx-auto flex max-w-2xl flex-col gap-6">
        <TeacherPageHeader
          title="Cadastrar novo aluno"
          subtitle="O código de acesso e o PIN de 6 dígitos são gerados automaticamente."
          backTo="/professor"
          backLabel="Voltar ao painel"
        />

        <Card>
          <CardHeader className="border-b border-[var(--color-border)] pb-4">
            <div className="flex items-center gap-2 text-[var(--color-primary)]">
              <UserPlus className="h-5 w-5" aria-hidden="true" />
              <h2 className="text-base font-bold">Dados do aluno</h2>
            </div>
          </CardHeader>

          <CardContent className="pt-5">
            <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4" noValidate>
              <Input
                label="Nome completo"
                placeholder="Ex.: Marina Costa"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={NAME_MAX_LEN}
                disabled={busy}
              />

              <Input
                label="E-mail (opcional)"
                type="email"
                placeholder="aluno@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                maxLength={EMAIL_MAX_LEN}
                disabled={busy}
              />

              {error && (
                <p role="alert" className="text-xs font-semibold text-[var(--color-bad)]">
                  {error}
                </p>
              )}

              <div>
                <Button type="submit" loading={busy}>
                  Cadastrar aluno
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {created && (
          <div className="flex flex-col gap-3">
            <CredentialCard
              title="Credenciais do aluno"
              warning="Este PIN é exibido apenas uma vez. Copie e envie ao aluno em canal seguro; ao sair desta tela ele não poderá mais ser consultado."
              rows={[
                { label: 'Aluno', value: created.student.name, mono: false },
                { label: 'Código', value: created.student.code },
                { label: 'PIN', value: created.pin },
                { label: 'Site', value: siteUrl, mono: false },
              ]}
            />

            <div className="flex justify-end">
              <Link
                to={`/professor/aluno/${created.student.code}`}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--color-accent)] hover:underline"
              >
                Abrir página do aluno
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
