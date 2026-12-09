import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { KeyRound, Lock } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/layout';
import { CredentialCard } from '@/components/shared/CredentialCard';
import { SkillPerformanceSection } from '@/components/teacher/SkillPerformanceSection';
import { TeacherPageHeader } from '@/components/teacher/TeacherPageHeader';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  ProgressBar,
  type BadgeVariant,
} from '@/components/ui';
import { useApp, useDialog } from '@/contexts/AppContext';
import { friendlyDbError } from '@/services/supabase';
import {
  formatDatePtBr,
  getStudentProgress,
  getStudentUnitsStatus,
  useGradingIndex,
} from '@/services/teacherProgress';

export function StudentDetailPage() {
  const navigate = useNavigate();
  const { code = '' } = useParams<{ code: string }>();
  const {
    session,
    students,
    states,
    syncStatus,
    pendingOpsCount,
    logout,
    refreshTeacherData,
    resetStudentPin,
  } = useApp();
  const { alert, confirm } = useDialog();
  const { gradingIndex } = useGradingIndex();

  const [pinBusy, setPinBusy] = useState(false);
  const [newPin, setNewPin] = useState<string | null>(null);

  useEffect(() => {
    setNewPin(null);
    void refreshTeacherData(false);
  }, [code, refreshTeacherData]);

  const student = students[code];
  if (!student || (session?.email && student.teacher && student.teacher !== session.email)) {
    return <Navigate to="/professor/alunos" replace />;
  }

  const p = getStudentProgress(student.code, states, gradingIndex);
  const units = getStudentUnitsStatus(student.code, states);

  const avgLabel =
    p.gradedTotal > 0 ? `${Math.round((p.gradedSum / p.gradedTotal) * 100)}%` : '—';
  const pctDone = p.total > 0 ? Math.round((p.done / p.total) * 100) : 0;

  const handleResetPin = async () => {
    if (student.hasPin) {
      const ok = await confirm(
        `Gerar um novo PIN de 6 dígitos para ${student.name}? O PIN anterior deixará de funcionar.`,
        'Gerar novo PIN',
        true,
      );
      if (!ok) return;
    }

    setPinBusy(true);
    try {
      const pin = await resetStudentPin(student.code);
      setNewPin(pin);
      toast.success('PIN gerado com sucesso.');
    } catch (err) {
      await alert(`Não foi possível gerar o PIN. ${friendlyDbError(err)}`, 'Erro');
    } finally {
      setPinBusy(false);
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
        { label: 'Meus alunos', to: '/professor/alunos' },
        { label: student.name },
      ]}
      onLogout={() => void logout()}
    >
      <div className="flex flex-col gap-6">
        <TeacherPageHeader
          title={student.name}
          subtitle={`Código: ${student.code}${student.email ? ` • ${student.email}` : ''} • Cadastro: ${formatDatePtBr(student.createdAt)} • Última entrega: ${formatDatePtBr(p.last)}`}
          backTo="/professor/alunos"
          backLabel="Voltar para Meus alunos"
        />

        {/* 5 Stat Cards */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <Card className="p-4">
            <div className="text-xs font-semibold text-slate-500">Onde está</div>
            <div className="mt-1 text-base font-bold text-[var(--color-primary)]">
              {p.current ? `Assunto ${p.current}` : 'Concluído'}
            </div>
          </Card>

          <Card className="p-4">
            <div className="text-xs font-semibold text-slate-500">Próxima atividade</div>
            <div className="mt-1 text-sm font-bold text-[var(--color-primary)] truncate">
              {p.next ? p.next.id : 'Todas feitas'}
            </div>
          </Card>

          <Card className="p-4">
            <div className="text-xs font-semibold text-slate-500">Atividades feitas</div>
            <div className="mt-1 text-base font-bold text-[var(--color-primary)] tabular-nums">
              {p.done}/{p.total} ({pctDone}%)
            </div>
          </Card>

          <Card className="p-4">
            <div className="text-xs font-semibold text-slate-500">Média (avaliadas)</div>
            <div className="mt-1 text-base font-bold text-[var(--color-primary)] tabular-nums">
              {avgLabel}
            </div>
          </Card>

          <Card className="p-4">
            <div className="text-xs font-semibold text-slate-500">A corrigir</div>
            <div className="mt-1 text-base font-bold text-[var(--color-primary)] tabular-nums">
              {p.pending}
            </div>
          </Card>
        </div>

        {/* Acesso do aluno (PIN) */}
        <Card>
          <CardHeader className="flex flex-wrap items-center justify-between gap-3 pb-3">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-[var(--color-primary)]">
                <KeyRound className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-base font-bold text-[var(--color-primary)]">
                  Acesso do aluno
                </h2>
                <p className="text-xs text-slate-500">
                  {student.hasPin
                    ? 'O aluno possui um PIN ativo (não é armazenado em texto claro).'
                    : 'Este aluno ainda não possui PIN definido.'}
                </p>
              </div>
            </div>

            <Button
              type="button"
              size="sm"
              variant="secondary"
              loading={pinBusy}
              onClick={() => void handleResetPin()}
            >
              {student.hasPin ? 'Gerar novo PIN' : 'Gerar PIN'}
            </Button>
          </CardHeader>

          {newPin && (
            <CardContent className="pt-2">
              <CredentialCard
                title="Novo PIN gerado"
                warning="Exibido apenas uma vez. Copie e envie ao aluno; ao sair desta página não será mais possível visualizá-lo."
                rows={[
                  { label: 'Aluno', value: student.name, mono: false },
                  { label: 'Código', value: student.code },
                  { label: 'PIN', value: newPin },
                  { label: 'Site', value: siteUrl, mono: false },
                ]}
              />
            </CardContent>
          )}
        </Card>

        {/* Grade das 6 Unidades */}
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-bold text-[var(--color-primary)]">
            Unidades do aluno (progresso real)
          </h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {units.map((u) => {
              const locked = !u.accessible;
              let badgeVariant: BadgeVariant = 'neutral';
              let badgeLabel = 'Bloqueada';
              if (!locked) {
                if (u.status === 'done') {
                  badgeVariant = 'done';
                  badgeLabel = 'Concluída';
                } else if (u.status === 'progress') {
                  badgeVariant = 'progress';
                  badgeLabel = 'Em andamento';
                } else {
                  badgeVariant = 'info';
                  badgeLabel = 'Disponível';
                }
              }

              return (
                <Card
                  key={u.num}
                  interactive={!locked}
                  locked={locked}
                  onClick={() => {
                    if (!locked) navigate(`/professor/aluno/${student.code}/unidade/${u.num}`);
                  }}
                  className="flex flex-col justify-between"
                >
                  <CardHeader>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Unidade {u.num}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {u.pending > 0 && <Badge variant="pending">{u.pending} a corrigir</Badge>}
                        <Badge variant={badgeVariant}>
                          {locked && <Lock className="h-3 w-3" aria-hidden="true" />}
                          {badgeLabel}
                        </Badge>
                      </div>
                    </div>
                    <h3 className="mt-2 text-base font-bold text-[var(--color-primary)]">
                      {u.title}
                    </h3>
                    <p className="mt-1 text-xs text-slate-500">{u.subtitle}</p>
                  </CardHeader>

                  <CardContent className="pt-0">
                    {!locked && (
                      <ProgressBar
                        value={u.done}
                        max={u.total}
                        label={`${u.done}/${u.total} atividades`}
                        showPercentage
                      />
                    )}
                  </CardContent>

                  <CardFooter className="text-xs text-slate-600 tabular-nums">
                    {locked
                      ? `Requer conclusão da Unidade ${u.num - 1}`
                      : 'Clique para ver os assuntos'}
                  </CardFooter>
                </Card>
              );
            })}
          </div>
        </section>

        <SkillPerformanceSection skills={p.skills} />
      </div>
    </AppShell>
  );
}
