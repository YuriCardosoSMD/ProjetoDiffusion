import { useEffect, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AppProvider, useApp } from '@/contexts/AppContext';
import { LoginPage } from '@/pages/auth/LoginPage';
import { RecoverPasswordPage } from '@/pages/auth/RecoverPasswordPage';
import { TeacherSignupPage } from '@/pages/auth/TeacherSignupPage';
import { LessonPage } from '@/pages/student/LessonPage';
import { UnitTopicsPage } from '@/pages/student/UnitTopicsPage';
import { UnitsPage } from '@/pages/student/UnitsPage';
import { GabaritosPage } from '@/pages/teacher/GabaritosPage';
import { NewStudentPage } from '@/pages/teacher/NewStudentPage';
import { PendingReviewsPage } from '@/pages/teacher/PendingReviewsPage';
import { StudentDetailPage } from '@/pages/teacher/StudentDetailPage';
import { StudentLessonPage } from '@/pages/teacher/StudentLessonPage';
import { StudentUnitPage } from '@/pages/teacher/StudentUnitPage';
import { StudentsPage } from '@/pages/teacher/StudentsPage';
import { TeacherAccountPage } from '@/pages/teacher/TeacherAccountPage';
import { TeacherHubPage } from '@/pages/teacher/TeacherHubPage';
import { audioManager } from '@/services/audio';

function BootLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--color-bg)] text-slate-600">
      <div className="flex items-center gap-2.5 text-sm font-semibold">
        <Loader2 className="h-5 w-5 animate-spin text-[var(--color-accent)]" aria-hidden="true" />
        <span>Carregando Diffusion…</span>
      </div>
    </div>
  );
}

function RequireStudent({ children }: { children: ReactNode }) {
  const { booting, session } = useApp();
  if (booting) return <BootLoader />;
  if (!session) return <Navigate to="/login" replace />;
  if (session.role !== 'student') return <Navigate to="/professor" replace />;
  return <>{children}</>;
}

function RequireTeacher({ children }: { children: ReactNode }) {
  const { booting, session } = useApp();
  if (booting) return <BootLoader />;
  if (!session) return <Navigate to="/login" replace />;
  if (session.role !== 'teacher') return <Navigate to="/unidades" replace />;
  return <>{children}</>;
}

function PublicOnly({ children }: { children: ReactNode }) {
  const { booting, session } = useApp();
  if (booting) return <BootLoader />;
  if (session?.role === 'student') return <Navigate to="/unidades" replace />;
  if (session?.role === 'teacher') return <Navigate to="/professor" replace />;
  return <>{children}</>;
}

function SmartHomeRedirect() {
  const { booting, session } = useApp();
  if (booting) return <BootLoader />;
  if (session?.role === 'student') return <Navigate to="/unidades" replace />;
  if (session?.role === 'teacher') return <Navigate to="/professor" replace />;
  return <Navigate to="/login" replace />;
}

function RouteEffects() {
  const { pathname } = useLocation();

  useEffect(() => {
    audioManager.stop();

    if (pathname === '/login') document.title = 'Diffusion — Entrar';
    else if (pathname === '/cadastro-professor') document.title = 'Diffusion — Criar conta';
    else if (pathname === '/recuperar-senha') document.title = 'Diffusion — Redefinir senha';
    else if (pathname === '/unidades') document.title = 'Diffusion — Unidades';
    else if (/^\/unidade\/(\d+)\/([1-6][A-Ca-c])$/.test(pathname)) {
      const m = pathname.match(/^\/unidade\/(\d+)\/([1-6][A-Ca-c])$/);
      document.title = m ? `Diffusion — Unidade ${m[1]} • ${m[2].toUpperCase()}` : 'Diffusion';
    } else if (/^\/unidade\/(\d+)$/.test(pathname)) {
      const m = pathname.match(/^\/unidade\/(\d+)$/);
      document.title = m ? `Diffusion — Unidade ${m[1]}` : 'Diffusion';
    } else if (pathname === '/professor') {
      document.title = 'Diffusion — Painel do Professor';
    } else if (pathname === '/professor/cadastrar') {
      document.title = 'Diffusion — Cadastrar aluno';
    } else if (pathname === '/professor/alunos') {
      document.title = 'Diffusion — Meus alunos';
    } else if (pathname === '/professor/pendentes') {
      document.title = 'Diffusion — Correções pendentes';
    } else if (pathname === '/professor/gabaritos') {
      document.title = 'Diffusion — Gabarito do Professor';
    } else if (pathname === '/professor/conta') {
      document.title = 'Diffusion — Minha conta';
    } else if (/^\/professor\/aluno\/[^/]+\/licao\/([1-6][A-Ca-c])$/i.test(pathname)) {
      const m = pathname.match(/\/licao\/([1-6][A-Ca-c])$/i);
      document.title = m ? `Diffusion — Correção • Assunto ${m[1].toUpperCase()}` : 'Diffusion';
    } else if (/^\/professor\/aluno\/[^/]+\/unidade\/(\d+)$/.test(pathname)) {
      const m = pathname.match(/\/unidade\/(\d+)$/);
      document.title = m ? `Diffusion — Aluno • Unidade ${m[1]}` : 'Diffusion';
    } else if (pathname.startsWith('/professor/aluno/')) {
      document.title = 'Diffusion — Desempenho do aluno';
    } else {
      document.title = 'Diffusion — Portal de Aulas de Inglês';
    }

    const timer = window.setTimeout(() => {
      const h1 = document.querySelector<HTMLElement>('main h1, header h1');
      if (h1) h1.focus({ preventScroll: true });
    }, 30);

    return () => window.clearTimeout(timer);
  }, [pathname]);

  return null;
}

export function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <RouteEffects />
        <Routes>
          <Route
            path="/login"
            element={
              <PublicOnly>
                <LoginPage />
              </PublicOnly>
            }
          />
          <Route
            path="/cadastro-professor"
            element={
              <PublicOnly>
                <TeacherSignupPage />
              </PublicOnly>
            }
          />
          <Route
            path="/recuperar-senha"
            element={
              <PublicOnly>
                <RecoverPasswordPage />
              </PublicOnly>
            }
          />

          <Route
            path="/unidades"
            element={
              <RequireStudent>
                <UnitsPage />
              </RequireStudent>
            }
          />
          <Route
            path="/unidade/:unitNum"
            element={
              <RequireStudent>
                <UnitTopicsPage />
              </RequireStudent>
            }
          />
          <Route
            path="/unidade/:unitNum/:lessonCode"
            element={
              <RequireStudent>
                <LessonPage />
              </RequireStudent>
            }
          />

          <Route
            path="/professor"
            element={
              <RequireTeacher>
                <TeacherHubPage />
              </RequireTeacher>
            }
          />
          <Route
            path="/professor/cadastrar"
            element={
              <RequireTeacher>
                <NewStudentPage />
              </RequireTeacher>
            }
          />
          <Route
            path="/professor/alunos"
            element={
              <RequireTeacher>
                <StudentsPage />
              </RequireTeacher>
            }
          />
          <Route
            path="/professor/pendentes"
            element={
              <RequireTeacher>
                <PendingReviewsPage />
              </RequireTeacher>
            }
          />
          <Route
            path="/professor/gabaritos"
            element={
              <RequireTeacher>
                <GabaritosPage />
              </RequireTeacher>
            }
          />
          <Route
            path="/professor/conta"
            element={
              <RequireTeacher>
                <TeacherAccountPage />
              </RequireTeacher>
            }
          />
          <Route
            path="/professor/aluno/:code"
            element={
              <RequireTeacher>
                <StudentDetailPage />
              </RequireTeacher>
            }
          />
          <Route
            path="/professor/aluno/:code/unidade/:unitNum"
            element={
              <RequireTeacher>
                <StudentUnitPage />
              </RequireTeacher>
            }
          />
          <Route
            path="/professor/aluno/:code/licao/:lessonCode"
            element={
              <RequireTeacher>
                <StudentLessonPage />
              </RequireTeacher>
            }
          />
          <Route
            path="/professor/*"
            element={<Navigate to="/professor" replace />}
          />

          <Route path="/" element={<SmartHomeRedirect />} />
          <Route path="*" element={<SmartHomeRedirect />} />
        </Routes>
      </BrowserRouter>
    </AppProvider>
  );
}
