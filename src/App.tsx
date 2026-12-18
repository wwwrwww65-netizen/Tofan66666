import React, { Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { ensureDatabaseSeeded } from './lib/db';
import { applyThemeToDocument, useAppStore } from './store/useAppStore';
import { OfflineIndicator, ToastContainer } from './components/shared/SharedUI';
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

function ReadyGate({ ready, children }: { ready: boolean; children: React.ReactNode }) {
  if (!ready) return <PageLoader />;
  return <Suspense fallback={<PageLoader />}>{children}</Suspense>;
}

function RequireRole({
  role,
  ready,
  children,
}: {
  role: UserRole;
  ready: boolean;
  children: React.ReactNode;
}) {
  const { currentUser, authHydrated } = useAppStore();
  if (!ready || !authHydrated) return <PageLoader />;
  if (!currentUser) return <Navigate to="/" replace />;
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
    // Quietly prefetch the Portal chunk once the hotspot page is idle for instant transition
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
  const { hydrateAuth, theme } = useAppStore();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      await ensureDatabaseSeeded();
      await hydrateAuth();
      if (active) setReady(true);
    })();
    return () => {
      active = false;
    };
  }, [hydrateAuth]);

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
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<NetworkLoginHome />} />
        <Route
          path="/portal"
          element={
            <ReadyGate ready={ready}>
              <PortalPage />
            </ReadyGate>
          }
        />
        <Route
          path="/register"
          element={
            <ReadyGate ready={ready}>
              <RegisterPage />
            </ReadyGate>
          }
        />
        <Route
          path="/distributor/*"
          element={
            <RequireRole role="DISTRIBUTOR" ready={ready}>
              <DistributorDashboard />
            </RequireRole>
          }
        />
        <Route
          path="/customer/*"
          element={
            <RequireRole role="CUSTOMER" ready={ready}>
              <CustomerDashboard />
            </RequireRole>
          }
        />
        <Route
          path="/admin/*"
          element={
            <RequireRole role="ADMIN" ready={ready}>
              <AdminDashboard />
            </RequireRole>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <ToastContainer />
      <OfflineIndicator />
    </BrowserRouter>
  );
}
