import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { AppShell } from '@/components/layout';
import { TeacherPageHeader } from '@/components/teacher/TeacherPageHeader';
import { Badge, Card } from '@/components/ui';
import { useApp } from '@/contexts/AppContext';
import {
  collectPendingItems,
  formatDatePtBr,
  useGradingIndex,
} from '@/services/teacherProgress';

export function PendingReviewsPage() {
  const navigate = useNavigate();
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

  const rows = collectPendingItems(students, session?.email ?? '', states, gradingIndex);

  return (
    <AppShell
      user={session}
      syncStatus={syncStatus}
      pendingOpsCount={pendingOpsCount}
      breadcrumbs={[
        { label: 'Painel do Professor', to: '/professor' },
        { label: 'Correções pendentes' },
      ]}
      onLogout={() => void logout()}
    >
      <div className="flex flex-col gap-6">
        <TeacherPageHeader
          title="Correções pendentes"
          subtitle="Entregas de produção escrita e práticas em aula ordenadas da mais antiga para a mais recente."
          backTo="/professor"
          backLabel="Voltar ao painel"
        />

        {rows.length === 0 ? (
          <Card className="p-8 flex flex-col items-center gap-2 text-center">
            <CheckCircle2 className="h-8 w-8 text-[var(--color-ok)]" aria-hidden="true" />
            <p className="text-base font-bold text-[var(--color-primary)]">
              Tudo em dia!
            </p>
            <p className="text-sm text-slate-600">
              Nenhuma produção escrita ou prática oral aguardando correção no momento.
            </p>
          </Card>
        ) : (
          <div className="flex flex-col gap-3">
            {rows.map(({ student, item }) => (
              <Card
                key={`${student.code}-${item.id}`}
                interactive
                onClick={() =>
                  navigate(`/professor/aluno/${student.code}/licao/${item.lesson}?focus=${item.id}`)
                }
                className="p-4 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-[var(--color-primary)]">
                      {student.name}
                    </span>
                    <span className="text-xs font-mono text-slate-500">
                      ({student.code})
                    </span>
                    <Badge variant="neutral">Assunto {item.lesson}</Badge>
                  </div>

                  <div className="text-sm font-medium text-slate-800">{item.title}</div>

                  <div className="text-xs text-slate-500 tabular-nums">
                    {item.mode === 'open' ? 'Produção escrita' : 'Prática em aula'} • Entregue em{' '}
                    {formatDatePtBr(item.state?.submittedAt)}
                  </div>
                </div>

                <Badge variant="pending">
                  {item.mode === 'open' ? 'Corrigir texto' : 'Confirmar prática'}
                </Badge>
              </Card>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
