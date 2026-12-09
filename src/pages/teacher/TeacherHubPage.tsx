import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BookOpenCheck,
  ClipboardCheck,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { AppShell } from '@/components/layout';
import { TeacherPageHeader } from '@/components/teacher/TeacherPageHeader';
import { Badge, Card, CardContent, CardHeader } from '@/components/ui';
import { useApp } from '@/contexts/AppContext';
import {
  collectPendingItems,
  getStudentsOfTeacher,
  useGradingIndex,
} from '@/services/teacherProgress';

export function TeacherHubPage() {
  const {
    session,
    students,
    states,
    syncStatus,
    pendingOpsCount,
    logout,
    refreshTeacherData,
  } = useApp();
  const { gradingIndex } = useGradingIndex();

  useEffect(() => {
    void refreshTeacherData(false);
  }, [refreshTeacherData]);

  const teacherEmail = session?.email ?? '';
  const myStudents = getStudentsOfTeacher(students, teacherEmail);
  const pendingItems = collectPendingItems(students, teacherEmail, states, gradingIndex);

  const cards = [
    {
      to: '/professor/cadastrar',
      title: 'Cadastrar novo aluno',
      desc: 'Gere código de acesso e PIN de 6 dígitos para um novo aluno.',
      icon: UserPlus,
      badge: { variant: 'info' as const, label: 'Novo acesso' },
    },
    {
      to: '/professor/alunos',
      title: 'Meus alunos',
      desc: 'Acompanhe progresso por unidade, assunto, notas e PINs.',
      icon: Users,
      badge: {
        variant: 'neutral' as const,
        label: `${myStudents.length} cadastrado(s)`,
      },
    },
    {
      to: '/professor/pendentes',
      title: 'Correções pendentes',
      desc: 'Produções escritas e práticas orais aguardando sua revisão.',
      icon: ClipboardCheck,
      badge:
        pendingItems.length > 0
          ? { variant: 'pending' as const, label: `${pendingItems.length} pendente(s)` }
          : { variant: 'done' as const, label: 'Em dia' },
    },
    {
      to: '/professor/gabaritos',
      title: 'Gabarito do Professor',
      desc: 'Orientações pedagógicas e respostas comentadas das Unidades 1 a 6.',
      icon: BookOpenCheck,
      badge: { variant: 'neutral' as const, label: 'Unidades 1–6' },
    },
    {
      to: '/professor/conta',
      title: 'Minha conta',
      desc: 'Altere sua senha ou gere uma nova chave de recuperação.',
      icon: ShieldCheck,
      badge: session?.hasRecovery
        ? { variant: 'done' as const, label: 'Protegida' }
        : { variant: 'progress' as const, label: 'Configurar' },
    },
  ];

  return (
    <AppShell
      user={session}
      syncStatus={syncStatus}
      pendingOpsCount={pendingOpsCount}
      breadcrumbs={[{ label: 'Painel do Professor' }]}
      onLogout={() => void logout()}
    >
      <div className="flex flex-col gap-6">
        <TeacherPageHeader
          title="Painel do Professor"
          subtitle={`Bem-vindo(a), ${session?.name ?? 'Professor'}.`}
        />

        {session && !session.hasRecovery && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
              <span>
                Você ainda não possui uma <strong>chave de recuperação</strong> ativa. Gere uma em{' '}
                <em>Minha conta</em> para proteger seu acesso.
              </span>
            </div>
            <Link
              to="/professor/conta"
              className="text-xs font-bold text-[var(--color-accent)] hover:underline"
            >
              Configurar agora →
            </Link>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((c) => {
            const Icon = c.icon;
            return (
              <Link key={c.to} to={c.to} className="block no-underline">
                <Card interactive className="h-full flex flex-col justify-between">
                  <CardHeader>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-[var(--color-primary)]">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <Badge variant={c.badge.variant}>{c.badge.label}</Badge>
                    </div>
                    <h2 className="mt-3 text-base font-bold text-[var(--color-primary)]">
                      {c.title}
                    </h2>
                  </CardHeader>
                  <CardContent className="pt-0 text-sm text-slate-600">{c.desc}</CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      </div>
    </AppShell>
  );
}
