import { createBrowserRouter, Outlet, ScrollRestoration } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { PageLoader } from './components/ui/Spinner';
import AppLayout from './layouts/AppLayout';
import AuthLayout from './layouts/AuthLayout';
import DashboardPage from './pages/DashboardPage';
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import NotFoundPage from './pages/NotFoundPage';
import RegisterPage from './pages/RegisterPage';
import SemesterPage from './pages/SemesterPage';

// The study pages pull in Markdown, KaTeX and pdf.js, so they load on demand.
const page = (load) => async () => ({ Component: (await load()).default });

function Root() {
  return (
    <>
      <ScrollRestoration />
      <Outlet />
    </>
  );
}

const router = createBrowserRouter([
  {
    element: <Root />,
    // Shown while a lazily loaded page is fetched on first load.
    hydrateFallbackElement: <PageLoader />,
    children: [
      { index: true, element: <LandingPage /> },
      {
        element: <AuthLayout />,
        children: [
          { path: 'login', element: <LoginPage /> },
          { path: 'register', element: <RegisterPage /> },
        ],
      },
      {
        // Everything below needs a signed-in student.
        element: <AppLayout />,
        children: [
          { path: 'dashboard', element: <DashboardPage /> },
          { path: 'semesters/:semesterId', element: <SemesterPage /> },
          { path: 'subjects/:subjectId', lazy: page(() => import('./pages/SubjectPage')) },
          { path: 'subjects/:subjectId/learn', lazy: page(() => import('./pages/LearnPage')) },
          { path: 'subjects/:subjectId/outline', lazy: page(() => import('./pages/OutlinePage')) },
          { path: 'subjects/:subjectId/practice', lazy: page(() => import('./pages/PracticePage')) },
          { path: 'quizzes/:quizId', lazy: page(() => import('./pages/QuizPage')) },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);

export default function App() {
  return <RouterProvider router={router} />;
}
