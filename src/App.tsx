import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AppProvider } from '@/contexts/AppContext';
import { useApp } from '@/contexts/useApp';
import { LoginPage } from '@/pages/auth/LoginPage';
import { RecoverPasswordPage } from '@/pages/auth/RecoverPasswordPage';
import { TeacherSignupPage } from '@/pages/auth/TeacherSignupPage';
import { audioManager } from '@/services/audio';

/* ---------- Páginas carregadas sob demanda (code splitting) ----------
 * Login, cadastro e recuperação ficam no pacote principal (primeira tela).
 * Páginas do aluno e do professor viram chunks separados, baixados só
 * quando a rota é acessada. Assim o gabarito e as telas do professor
 * não são enviados para quem abre o login ou a área do aluno.
 */
const UnitsPage = lazy(() =>
  import('@/pages/student/UnitsPage').then((m) => ({ default: m.UnitsPage })),
);
const UnitTopicsPage = lazy(() =>
  import('@/pages/student/UnitTopicsPage').then((m) => ({ default: m.UnitTopicsPage })),
);
const LessonPage = lazy(() =>
  import('@/pages/student/LessonPage').then((m) => ({ default: m.LessonPage })),
);

const TeacherHubPage = lazy(() =>
  import('@/pages/teacher/TeacherHubPage').then((m) => ({ default: m.TeacherHubPage })),
);
const NewStudentPage = lazy(() =>
  import('@/pages/teacher/NewStudentPage').then((m) => ({ default: m.NewStudentPage })),
);
const StudentsPage = lazy(() =>
  import('@/pages/teacher/StudentsPage').then((m) => ({ default: m.StudentsPage })),
);
const PendingReviewsPage = lazy(() =>
  import('@/pages/teacher/PendingReviewsPage').then((m) => ({ default: m.PendingReviewsPage })),
);
const GabaritosPage = lazy(() =>
  import('@/pages/teacher/GabaritosPage').then((m) => ({ default: m.GabaritosPage })),
);
const TeacherAccountPage = lazy(() =>
  import('@/pages/teacher/TeacherAccountPage').then((m) => ({ default: m.TeacherAccountPage })),
);
const StudentDetailPage = lazy(() =>
  import('@/pages/teacher/StudentDetailPage').then((m) => ({ default: m.StudentDetailPage })),
);
const StudentUnitPage = lazy(() =>
  import('@/pages/teacher/StudentUnitPage').then((m) => ({ default: m.StudentUnitPage })),
);
const StudentLessonPage = lazy(() =>
  import('@/pages/teacher/StudentLessonPage').then((m) => ({ default: m.StudentLessonPage })),
);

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

    // Com lazy loading, o <h1> pode ainda não existir: tenta por até ~1,5 s.
    let tries = 0;
    let timer = 0;
    const focusH1 = () => {
      const h1 = document.querySelector<HTMLElement>('main h1, header h1');
      if (h1) {
        h1.focus({ preventScroll: true });
      } else if (tries++ < 50) {
        timer = window.setTimeout(focusH1, 30);
      }
    };
    timer = window.setTimeout(focusH1, 30);

    return () => window.clearTimeout(timer);
  }, [pathname]);

  return null;
}

export function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <RouteEffects />
        <Suspense fallback={<BootLoader />}>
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
        </Suspense>
      </BrowserRouter>
    </AppProvider>
  );
}
