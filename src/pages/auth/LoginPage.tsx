import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, BookOpen, GraduationCap, UserCheck } from 'lucide-react';
import { AppShell } from '@/components/layout';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  Input,
  PasswordInput,
} from '@/components/ui';
import { useApp } from '@/contexts/AppContext';
import { validateEmailInput, validatePasswordInput } from '@/lib/validation';
import { friendlyDbError } from '@/services/supabase';

export function LoginPage() {
  const navigate = useNavigate();
  const {
    loginStudent,
    loginTeacher,
    pausedOwner,
    pendingOpsCount,
  } = useApp();

  const [studentCode, setStudentCode] = useState('');
  const [studentPin, setStudentPin] = useState('');
  const [studentError, setStudentError] = useState('');
  const [studentBusy, setStudentBusy] = useState(false);

  const [teacherEmail, setTeacherEmail] = useState('');
  const [teacherPassword, setTeacherPassword] = useState('');
  const [teacherError, setTeacherError] = useState('');
  const [teacherBusy, setTeacherBusy] = useState(false);

  useEffect(() => {
    if (!pausedOwner) return;
    if (pausedOwner.role === 'student' && pausedOwner.code) {
      setStudentCode((prev) => prev || pausedOwner.code || '');
    } else if (pausedOwner.role === 'teacher' && pausedOwner.email) {
      setTeacherEmail((prev) => prev || pausedOwner.email || '');
    }
  }, [pausedOwner]);

  const handleStudentSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanCode = studentCode.trim().toUpperCase();
    const cleanPin = studentPin.trim();
    if (!cleanCode) {
      setStudentError('Informe seu código de acesso.');
      return;
    }
    if (!/^\d{6}$/.test(cleanPin)) {
      setStudentError('O PIN deve ter exatamente 6 dígitos numéricos.');
      return;
    }
    setStudentError('');
    setStudentBusy(true);
    try {
      await loginStudent(cleanCode, cleanPin);
      navigate('/unidades', { replace: true });
    } catch (err) {
      setStudentError(friendlyDbError(err));
    } finally {
      setStudentBusy(false);
    }
  };

  const handleTeacherSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const emailRes = validateEmailInput(teacherEmail, false);
    if (emailRes.error) {
      setTeacherError(emailRes.error);
      return;
    }
    const pwdErr = validatePasswordInput(teacherPassword, false, 'Informe sua senha.');
    if (pwdErr) {
      setTeacherError(pwdErr);
      return;
    }
    setTeacherError('');
    setTeacherBusy(true);
    try {
      await loginTeacher(emailRes.value, teacherPassword);
      navigate('/professor', { replace: true });
    } catch (err) {
      setTeacherError(friendlyDbError(err));
    } finally {
      setTeacherBusy(false);
    }
  };

  return (
    <AppShell bare>
      <div className="mx-auto flex max-w-4xl flex-col gap-6 py-4 sm:py-8">
        <header className="text-center">
          <div className="mx-auto mb-3 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--color-primary)] text-white shadow-sm">
            <BookOpen className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 tabIndex={-1} className="text-3xl font-bold text-[var(--color-primary)] sm:text-4xl">
            Diffusion
          </h1>
          <p className="mt-2 text-sm text-slate-600 sm:text-base">
            Portal de aulas e atividades de inglês — escolha seu perfil para acessar.
          </p>
        </header>

        {pausedOwner && pendingOpsCount > 0 && (
          <div
            role="status"
            className="flex items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900"
          >
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
            <span>
              Sua sessão anterior expirou com <strong>{pendingOpsCount}</strong> alteração(ões) pendente(s).
              Entre novamente para sincronizar automaticamente.
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <Card className="border-t-4 border-t-[var(--color-student)]">
            <CardHeader className="border-b border-[var(--color-border)] pb-4">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-sky-50 text-[var(--color-student)]">
                  <GraduationCap className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-lg font-bold text-[var(--color-primary)]">
                    Acesso do Aluno
                  </h2>
                  <p className="text-xs text-slate-500">
                    Entre com o código e o PIN fornecidos pelo professor
                  </p>
                </div>
              </div>
            </CardHeader>

            <CardContent className="pt-5">
              <form onSubmit={(e) => void handleStudentSubmit(e)} className="flex flex-col gap-4" noValidate>
                <Input
                  label="Código do aluno"
                  placeholder="Ex.: ALU-7K3M9"
                  value={studentCode}
                  onChange={(e) => setStudentCode(e.target.value.toUpperCase())}
                  autoComplete="username"
                  maxLength={20}
                  disabled={studentBusy}
                />

                <PasswordInput
                  label="PIN (6 dígitos)"
                  placeholder="••••••"
                  value={studentPin}
                  onChange={(e) => setStudentPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  inputMode="numeric"
                  maxLength={6}
                  autoComplete="current-password"
                  disabled={studentBusy}
                />

                {studentError && (
                  <p role="alert" className="text-xs font-semibold text-[var(--color-bad)]">
                    {studentError}
                  </p>
                )}

                <Button
                  type="submit"
                  loading={studentBusy}
                  className="mt-1 w-full bg-[var(--color-student)] border-[var(--color-student)] hover:bg-sky-700 hover:border-sky-700"
                >
                  Entrar como aluno
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="border-t-4 border-t-[var(--color-primary)]">
            <CardHeader className="border-b border-[var(--color-border)] pb-4">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-[var(--color-primary)]">
                  <UserCheck className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-lg font-bold text-[var(--color-primary)]">
                    Acesso do Professor
                  </h2>
                  <p className="text-xs text-slate-500">
                    Gerencie turmas, corrija atividades e acompanhe notas
                  </p>
                </div>
              </div>
            </CardHeader>

            <CardContent className="pt-5">
              <form onSubmit={(e) => void handleTeacherSubmit(e)} className="flex flex-col gap-4" noValidate>
                <Input
                  label="E-mail"
                  type="email"
                  placeholder="professor@escola.com"
                  value={teacherEmail}
                  onChange={(e) => setTeacherEmail(e.target.value)}
                  autoComplete="email"
                  maxLength={254}
                  disabled={teacherBusy}
                />

                <PasswordInput
                  label="Senha"
                  placeholder="Sua senha"
                  value={teacherPassword}
                  onChange={(e) => setTeacherPassword(e.target.value)}
                  autoComplete="current-password"
                  maxLength={72}
                  disabled={teacherBusy}
                />

                {teacherError && (
                  <p role="alert" className="text-xs font-semibold text-[var(--color-bad)]">
                    {teacherError}
                  </p>
                )}

                <Button type="submit" loading={teacherBusy} className="mt-1 w-full">
                  Entrar como professor
                </Button>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                  <Link
                    to="/recuperar-senha"
                    className="font-semibold text-[var(--color-accent)] hover:underline"
                  >
                    Esqueci minha senha
                  </Link>
                  <Link
                    to="/cadastro-professor"
                    className="font-semibold text-[var(--color-accent)] hover:underline"
                  >
                    Criar conta
                  </Link>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
