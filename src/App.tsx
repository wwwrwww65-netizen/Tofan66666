import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { applyThemeToDocument, useAppStore } from './store/useAppStore';
import { OfflineIndicator, ToastContainer } from './components/shared/SharedUI';
import { ErrorBoundary } from './components/shared/ErrorBoundary';
import type { UserRole } from './types/models';

const PortalPage = lazy(() => import('./features/portal/PortalPage'));
const RegisterPage = lazy(() => import('./features/registration/RegisterPage'));
const DistributorDashboard = lazy(() => import('./features/distributor/DistributorDashboard'));
const CustomerDashboard = lazy(() => import('./features/customer/CustomerDashboard'));
const AdminDashboard = lazy(() => import('./features/admin/AdminDashboard'));

function PageLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#060A13] text-slate-500 dark:text-slate-400">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
        <span className="text-xs font-bold">جاري التحميل...</span>
      </div>
    </div>
  );
}

function RequireRole({
  role,
  children,
}: {
  role: UserRole;
  children: React.ReactNode;
}) {
  const { currentUser, authHydrated } = useAppStore();
  if (!authHydrated) return <PageLoader />;
  if (!currentUser || currentUser.status !== 'ACTIVE') {
    return <Navigate to="/portal" replace />;
  }
  if (currentUser.role !== role) {
    if (currentUser.role === 'ADMIN') return <Navigate to="/admin" replace />;
    if (currentUser.role === 'DISTRIBUTOR') return <Navigate to="/distributor" replace />;
    return <Navigate to="/customer" replace />;
  }
  return <Suspense fallback={<PageLoader />}>{children}</Suspense>;
}

function NetworkLoginHome() {
  const navigate = useNavigate();

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === 'TOFAN_NAVIGATE' && typeof event.data.path === 'string') {
        const nextPath = event.data.path;
        if (nextPath.startsWith('/')) {
          navigate(nextPath);
        }
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [navigate]);

  useEffect(() => {
    const prefetch = () => {
      void import('./features/portal/PortalPage');
    };
    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      const id = window.requestIdleCallback(prefetch, { timeout: 2500 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = setTimeout(prefetch, 1500);
    return () => clearTimeout(timer);
  }, []);

  return (
    <iframe
      src="/hotspot/index.html?v=6"
      title="صفحة تسجيل الدخول - طوفان نت"
      className="fixed inset-0 w-screen h-screen border-0 m-0 p-0 block bg-[#060911]"
    />
  );
}

export default function App() {
  const { initAuth, theme } = useAppStore();

  useEffect(() => {
    const unsub = initAuth();
    return () => unsub();
  }, [initAuth]);

  useEffect(() => {
    applyThemeToDocument(theme);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      if (useAppStore.getState().theme === 'system') {
        applyThemeToDocument('system');
      }
    };
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [theme]);

  return (
    <ErrorBoundary>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<NetworkLoginHome />} />
          <Route
            path="/portal"
            element={
              <Suspense fallback={<PageLoader />}>
                <PortalPage />
              </Suspense>
            }
          />
          <Route
            path="/register"
            element={
              <Suspense fallback={<PageLoader />}>
                <RegisterPage />
              </Suspense>
            }
          />
          <Route
            path="/distributor/*"
            element={
              <RequireRole role="DISTRIBUTOR">
                <DistributorDashboard />
              </RequireRole>
            }
          />
          <Route
            path="/customer/*"
            element={
              <RequireRole role="CUSTOMER">
                <CustomerDashboard />
              </RequireRole>
            }
          />
          <Route
            path="/admin/*"
            element={
              <RequireRole role="ADMIN">
                <AdminDashboard />
              </RequireRole>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <ToastContainer />
        <OfflineIndicator />
      </BrowserRouter>
    </ErrorBoundary>
  );
}
