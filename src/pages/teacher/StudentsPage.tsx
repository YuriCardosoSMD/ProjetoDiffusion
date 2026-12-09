import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { AppShell } from '@/components/layout';
import { TeacherPageHeader } from '@/components/teacher/TeacherPageHeader';
import { Badge, Card, Input, ProgressBar } from '@/components/ui';
import { useApp } from '@/contexts/AppContext';
import { SEARCH_MAX_LEN } from '@/lib/validation';
import {
  getStudentProgress,
  getStudentsOfTeacher,
  normalizeSearch,
  useGradingIndex,
} from '@/services/teacherProgress';

export function StudentsPage() {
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

  const [query, setQuery] = useState('');

  useEffect(() => {
    void refreshTeacherData(false);
  }, [refreshTeacherData]);

  const all = getStudentsOfTeacher(students, session?.email ?? '');
  const cleanQ = normalizeSearch(query.slice(0, SEARCH_MAX_LEN));
  const filtered = all.filter(
    (s) =>
      !cleanQ ||
      normalizeSearch(s.name).includes(cleanQ) ||
      normalizeSearch(s.code).includes(cleanQ),
  );

  // Agrupar por letra inicial
  const groups: Array<{ letter: string; items: typeof filtered }> = [];
  for (const s of filtered) {
    const letter = normalizeSearch(s.name).charAt(0).toUpperCase() || '#';
    const lastGroup = groups[groups.length - 1];
    if (lastGroup && lastGroup.letter === letter) lastGroup.items.push(s);
    else groups.push({ letter, items: [s] });
  }

  return (
    <AppShell
      user={session}
      syncStatus={syncStatus}
      pendingOpsCount={pendingOpsCount}
      breadcrumbs={[
        { label: 'Painel do Professor', to: '/professor' },
        { label: 'Meus alunos' },
      ]}
      onLogout={() => void logout()}
    >
      <div className="flex flex-col gap-6">
        <TeacherPageHeader
          title={`Meus alunos (${all.length})`}
          subtitle="Clique em um aluno para acompanhar unidades, notas, correções e PIN."
          backTo="/professor"
          backLabel="Voltar ao painel"
        />

        <div className="flex flex-col gap-2">
          <div className="relative max-w-md">
            <Search
              className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400"
              aria-hidden="true"
            />
            <Input
              aria-label="Buscar aluno por nome ou código"
              placeholder="Buscar por nome ou código (ex.: ALU-)"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              maxLength={SEARCH_MAX_LEN}
              className="pl-9"
            />
          </div>

          {cleanQ && (
            <p className="text-xs font-medium text-slate-600 tabular-nums">
              Exibindo {filtered.length} de {all.length} aluno(s).
            </p>
          )}
        </div>

        {all.length === 0 ? (
          <Card className="p-6 text-center text-sm text-slate-600">
            Nenhum aluno cadastrado ainda.{' '}
            <Link
              to="/professor/cadastrar"
              className="font-semibold text-[var(--color-accent)] hover:underline"
            >
              Cadastrar novo aluno →
            </Link>
          </Card>
        ) : filtered.length === 0 ? (
          <Card className="p-6 text-center text-sm text-slate-600">
            Nenhum aluno encontrado para &ldquo;{query.trim()}&rdquo;.
          </Card>
        ) : (
          <div className="flex flex-col gap-5">
            {groups.map((grp) => (
              <section key={grp.letter} className="flex flex-col gap-2">
                <div
                  aria-hidden="true"
                  className="px-1 text-xs font-bold uppercase tracking-wider text-slate-500"
                >
                  {grp.letter}
                </div>

                {grp.items.map((s) => {
                  const p = getStudentProgress(s.code, states, gradingIndex);
                  const posLabel = p.current
                    ? `Unidade ${parseInt(p.current, 10)} • Assunto ${p.current}`
                    : 'Curso concluído (Unidades 1 a 6)';

                  return (
                    <Card
                      key={s.code}
                      interactive
                      onClick={() => navigate(`/professor/aluno/${s.code}`)}
                      className="p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-base font-bold text-[var(--color-primary)]">
                            {s.name}
                          </span>
                          <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                            {s.code}
                          </span>
                          {!s.hasPin && <Badge variant="pending">Sem PIN</Badge>}
                        </div>
                        <p className="text-xs text-slate-600">{posLabel}</p>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 sm:w-64">
                        <div className="flex-1 min-w-36">
                          <ProgressBar
                            value={p.done}
                            max={p.total}
                            label={`${p.done}/${p.total} atividades`}
                            showPercentage
                          />
                        </div>
                        {p.pending > 0 && (
                          <Badge variant="pending">{p.pending} a corrigir</Badge>
                        )}
                      </div>
                    </Card>
                  );
                })}
              </section>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
