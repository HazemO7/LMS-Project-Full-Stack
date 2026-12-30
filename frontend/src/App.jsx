/**
 * @file Root application component defining the global provider hierarchy,
 * route table (eager public pages vs lazy-loaded routes), and forced password rotation guard.
 */
import React, { Suspense, lazy, useLayoutEffect } from 'react';
import { BrowserRouter as Router, Link, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { AuthProvider } from './context/AuthProvider';
import { useAuth } from './context/AuthContext';
import { LanguageProvider } from './context/LanguageProvider';
import { useLanguage } from './context/LanguageContext';
import { ThemeProvider } from './context/ThemeProvider';
import { ToastProvider } from './context/ToastProvider';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { ScrollProgressButton } from './components/ScrollProgressButton';
import { ProtectedRoute } from './components/ProtectedRoute';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PageLoadingSkeleton } from '@/components/ui/RouteLoadingBar';
import { lazyRouteLoaders } from './routes/routeLoaders';

// Eagerly bundle primary entry pages so initial landing and catalog renders avoid lazy waterfalls.
import { Home } from './pages/Home';
import { Courses } from './pages/Courses';

// Code-split secondary, auth, and role-gated dashboard routes via shared loaders for hover prefetching.
const About = lazy(lazyRouteLoaders.About);
const Contact = lazy(lazyRouteLoaders.Contact);
const Login = lazy(lazyRouteLoaders.Login);
const Register = lazy(lazyRouteLoaders.Register);
const ForgotPassword = lazy(lazyRouteLoaders.ForgotPassword);
const ResetPassword = lazy(lazyRouteLoaders.ResetPassword);
const VerifyEmail = lazy(lazyRouteLoaders.VerifyEmail);
const CourseDetails = lazy(lazyRouteLoaders.CourseDetails);
const CreateCourse = lazy(lazyRouteLoaders.CreateCourse);
const Profile = lazy(lazyRouteLoaders.Profile);
const AdminDashboard = lazy(lazyRouteLoaders.AdminDashboard);
const InstructorDashboard = lazy(lazyRouteLoaders.InstructorDashboard);

const RouteFallback = () => {
  const { t } = useLanguage();
  return <PageLoadingSkeleton label={t('common.loadingPage')} />;
};

const NotFound = () => {
  const { t } = useLanguage();
  return (
    <section className="mx-auto max-w-xl px-4 py-16 sm:py-24">
      <div className="flex flex-col items-center rounded-md border border-mountain bg-surface p-8 text-center shadow-[var(--shadow-sheet-sm)] sm:p-12">
        <Badge variant="cobalt" className="font-mono-tabular px-2.5 py-1">
          404
        </Badge>
        <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          {t('notFound.title')}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
          {t('notFound.body')}
        </p>
        <div className="mt-7 flex w-full flex-col items-stretch justify-center gap-3 sm:w-auto sm:flex-row sm:items-center">
          <Button asChild className="px-6">
            <Link to="/courses">{t('notFound.cta')}</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/">{t('notFound.homeCta')}</Link>
          </Button>
        </div>
      </div>
    </section>
  );
};

const CourseDetailsRoute = () => {
  const { id } = useParams();
  return <CourseDetails key={id} />;
};

const isPasswordRotationExemptPath = (pathname) =>
  pathname === '/profile' ||
  pathname === '/forgot-password' ||
  pathname === '/reset-password' ||
  pathname.startsWith('/reset-password/') ||
  pathname.startsWith('/verify-email/');

const RouteScrollReset = () => {
  const { pathname, hash } = useLocation();

  useLayoutEffect(() => {
    const target = hash ? document.getElementById(hash.slice(1)) : null;
    if (target) {
      target.scrollIntoView();
      return;
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [pathname, hash]);

  return null;
};

const AppShell = () => {
  const { t } = useLanguage();
  const { currentUser } = useAuth();
  const location = useLocation();
  const mustRotatePw =
    Boolean(currentUser?.mustChangePassword) && !isPasswordRotationExemptPath(location.pathname);

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      <RouteScrollReset />
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:start-3 focus:z-50 focus:rounded-sm focus:bg-ink focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-canvas focus:shadow-[var(--shadow-sheet-md)]"
      >
        {t('nav.skipToContent')}
      </a>
      <Navbar />
      <main id="main-content" tabIndex={-1} className="flex-1 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-valley-ink">
        {mustRotatePw ? (
          <Navigate to="/profile" replace state={{ forcedPasswordChange: true }} />
        ) : (
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              {/* Public Routes */}
              <Route path="/" element={<Home />} />
              <Route path="/courses" element={<Courses />} />
              <Route path="/about" element={<About />} />
              <Route path="/contact" element={<Contact />} />
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password/:token" element={<ResetPassword />} />
              <Route path="/verify-email/:token" element={<VerifyEmail />} />

              {/* Protected Routes */}
              <Route
                path="/instructor"
                element={
                  <ProtectedRoute allowedRoles={['super_admin', 'admin', 'instructor']}>
                    <InstructorDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/course/new"
                element={
                  <ProtectedRoute allowedRoles={['super_admin', 'admin', 'instructor']}>
                    <CreateCourse />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin"
                element={
                  <ProtectedRoute allowedRoles={['super_admin', 'admin']}>
                    <AdminDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/course/:id"
                element={
                  <ProtectedRoute>
                    <CourseDetailsRoute />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/profile"
                element={
                  <ProtectedRoute>
                    <Profile />
                  </ProtectedRoute>
                }
              />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        )}
      </main>
      <Footer />
      <ScrollProgressButton />
    </div>
  );
};

function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <ToastProvider>
          <AuthProvider>
            <Router>
              <AppShell />
            </Router>
          </AuthProvider>
        </ToastProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}

export default App;
