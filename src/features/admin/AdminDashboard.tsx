import React, { Suspense, lazy, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  ChartNoAxesCombined,
  ClipboardList,
  FileText,
  Globe,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShoppingCart,
  Store,
  Ticket,
  Upload,
  UserCheck,
  UserRound,
  Wallet,
  Wifi,
  X,
} from 'lucide-react';
import { useAdminUsers } from '../../hooks/useFirestoreData';
import { useAppStore } from '../../store/useAppStore';
import { NotificationBell, PWAInstallButton, ThemeToggle } from '../../components/shared/SharedUI';

const AdminOverview = lazy(() => import('./AdminOverview'));
const AdminRegistrations = lazy(() => import('./AdminRegistrations'));
const AdminUsers = lazy(() => import('./AdminUsers'));
const AdminInventory = lazy(() => import('./AdminInventory'));
const AdminImportVouchers = lazy(() => import('./AdminImportVouchers'));
const AdminSalesView = lazy(() =>
  import('./AdminOperations').then((m) => ({ default: m.AdminSalesView })),
);
const AdminPaymentsDebtView = lazy(() =>
  import('./AdminOperations').then((m) => ({ default: m.AdminPaymentsDebtView })),
);
const AdminReportsView = lazy(() =>
  import('./AdminOperations').then((m) => ({ default: m.AdminReportsView })),
);
const AdminAuditView = lazy(() =>
  import('./AdminOperations').then((m) => ({ default: m.AdminAuditView })),
);
const AdminSettingsView = lazy(() =>
  import('./AdminOperations').then((m) => ({ default: m.AdminSettingsView })),
);

type AdminSection =
  | 'overview'
  | 'registrations'
  | 'distributors'
  | 'customers'
  | 'inventory'
  | 'import'
  | 'sales'
  | 'payments'
  | 'debts'
  | 'statements'
  | 'reports'
  | 'notifications'
  | 'audit'
  | 'settings';

interface NavGroup {
  title: string;
  items: Array<{ id: AdminSection; label: string; icon: React.ReactNode; badge?: number }>;
}

export default function AdminDashboard() {
  const navigate = useNavigate();
  const { currentUser, logout } = useAppStore();
  const [section, setSection] = useState<AdminSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const { users } = useAdminUsers(Boolean(currentUser));
  const pendingCount = useMemo(
    () => users.filter((u) => u.status === 'PENDING').length,
    [users],
  );

  if (!currentUser) return null;

  const navGroups: NavGroup[] = [
    {
      title: 'الرئيسية والحسابات',
      items: [
        { id: 'overview', label: 'لوحة المعلومات', icon: <LayoutDashboard className="w-4 h-4" /> },
        { id: 'registrations', label: 'طلبات التسجيل', icon: <UserCheck className="w-4 h-4" />, badge: pendingCount },
        { id: 'distributors', label: 'الموزعون', icon: <Store className="w-4 h-4" /> },
        { id: 'customers', label: 'العملاء', icon: <UserRound className="w-4 h-4" /> },
      ],
    },
    {
      title: 'الكروت والمبيعات',
      items: [
        { id: 'inventory', label: 'الكروت والمخزون', icon: <Ticket className="w-4 h-4" /> },
        { id: 'import', label: 'رفع الكروت', icon: <Upload className="w-4 h-4" /> },
        { id: 'sales', label: 'عمليات البيع', icon: <ShoppingCart className="w-4 h-4" /> },
      ],
    },
    {
      title: 'المالية والتقارير',
      items: [
        { id: 'payments', label: 'التحصيلات والسداد', icon: <Wallet className="w-4 h-4" /> },
        { id: 'debts', label: 'المديونيات', icon: <ClipboardList className="w-4 h-4" /> },
        { id: 'statements', label: 'كشوف الحسابات', icon: <FileText className="w-4 h-4" /> },
        { id: 'reports', label: 'التقارير والإحصائيات', icon: <ChartNoAxesCombined className="w-4 h-4" /> },
      ],
    },
    {
      title: 'النظام والرقابة',
      items: [
        { id: 'notifications', label: 'التنبيهات', icon: <Bell className="w-4 h-4" /> },
        { id: 'audit', label: 'سجل العمليات', icon: <History className="w-4 h-4" /> },
        { id: 'settings', label: 'إعدادات الشبكة والربط', icon: <Settings className="w-4 h-4" /> },
      ],
    },
  ];

  const allItems = navGroups.flatMap((g) => g.items);
  const currentLabel = allItems.find((i) => i.id === section)?.label ?? 'لوحة المعلومات';

  const handleLogout = async () => {
    await logout();
    navigate('/portal');
  };

  const selectSection = (id: AdminSection) => {
    setSection(id);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderSidebarNav = () => (
    <nav className="space-y-5">
      {navGroups.map((group) => (
        <div key={group.title} className="space-y-1">
          <div className="px-3 pb-1 text-[10px] font-bold tracking-wide text-slate-400 dark:text-slate-500">
            {group.title}
          </div>
          {group.items.map((item) => {
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectSection(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
                  active
                    ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/25'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge && item.badge > 0 ? (
                  <span
                    className={`min-w-[20px] h-5 px-1.5 rounded-md font-mono text-[11px] font-bold flex items-center justify-center ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      ))}
    </nav>
  );

  const mobileBottomTabs: Array<{
    id: AdminSection | 'more';
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    { id: 'overview', label: 'الرئيسية', icon: <LayoutDashboard className="w-5 h-5" /> },
    { id: 'registrations', label: 'الطلبات', icon: <UserCheck className="w-5 h-5" />, badge: pendingCount },
    { id: 'distributors', label: 'الموزعون', icon: <Store className="w-5 h-5" /> },
    { id: 'inventory', label: 'الكروت', icon: <Ticket className="w-5 h-5" /> },
    { id: 'more', label: 'المزيد', icon: <Menu className="w-5 h-5" /> },
  ];

  const isMoreSection = !['overview', 'registrations', 'distributors', 'inventory'].includes(section);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#060A13] text-slate-900 dark:text-slate-100">
      {/* Sticky Header */}
      <header className="h-16 px-3.5 sm:px-6 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/85 dark:bg-[#0B111E]/85 backdrop-blur-md flex items-center justify-between gap-3 sticky top-0 z-30 no-print">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="lg:hidden w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            aria-label="فتح القائمة"
          >
            <Menu className="w-4 h-4" />
          </button>
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-br from-blue-600 to-blue-800 text-white flex items-center justify-center shadow-sm shadow-blue-600/25 shrink-0">
            <Wifi className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate leading-tight">
              إدارة شبكة طوفان الأقصى
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate flex items-center gap-1.5">
              <span>{currentLabel}</span>
              <span className="hidden sm:inline">· {currentUser.fullName}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>صفحة الشبكة</span>
          </button>
          <PWAInstallButton />
          <NotificationBell user={currentUser} />
          <ThemeToggle />
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-2.5 sm:px-3 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-red-50 hover:text-red-700 hover:border-red-200 dark:hover:bg-red-950/40 dark:hover:text-red-300 dark:hover:border-red-900 transition-colors cursor-pointer whitespace-nowrap"
            title="تسجيل الخروج"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">خروج</span>
          </button>
        </div>
      </header>

      <div className="flex-1 flex min-h-0">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex w-68 border-l border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0B111E] flex-col justify-between p-4 shrink-0 overflow-y-auto no-print">
          {renderSidebarNav()}
          <div className="pt-4 mt-5 border-t border-slate-200/80 dark:border-slate-800/80 space-y-2">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 rounded-xl cursor-pointer transition-colors"
            >
              <Globe className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>صفحة دخول الشبكة</span>
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-xl cursor-pointer transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span>تسجيل الخروج</span>
            </button>
          </div>
        </aside>

        {/* Mobile Slide-Over Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex">
            <div
              className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs"
              onClick={() => setMobileMenuOpen(false)}
            />
            <div className="relative w-80 max-w-[86vw] bg-white dark:bg-[#0B111E] h-full p-4 overflow-y-auto shadow-2xl flex flex-col justify-between pb-safe">
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-3.5 border-b border-slate-200/80 dark:border-slate-800/80">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center">
                      <Wifi className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
                        القائمة الإدارية
                      </div>
                      <div className="text-[11px] text-slate-500">{currentUser.fullName}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center cursor-pointer"
                    aria-label="إغلاق القائمة"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {renderSidebarNav()}
              </div>
              <div className="mt-5 pt-4 border-t border-slate-200/80 dark:border-slate-800/80 space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    navigate('/');
                  }}
                  className="w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800/80 rounded-xl cursor-pointer"
                >
                  <Globe className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>العودة لصفحة الشبكة</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2 text-xs font-bold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 rounded-xl cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>تسجيل الخروج</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Active Admin Section Viewport */}
        <main className="flex-1 min-w-0 px-3.5 py-5 sm:p-6 lg:p-8 pb-24 lg:pb-10 max-w-7xl w-full mx-auto">
          <Suspense
            fallback={
              <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-500">
                <div className="w-7 h-7 rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
                <span className="text-xs font-bold">جاري تحميل القسم...</span>
              </div>
            }
          >
            {section === 'overview' && (
              <AdminOverview onNavigateSection={(tab) => selectSection(tab as AdminSection)} />
            )}
            {section === 'registrations' && <AdminRegistrations />}
            {section === 'distributors' && <AdminUsers role="DISTRIBUTOR" />}
            {section === 'customers' && <AdminUsers role="CUSTOMER" />}
            {section === 'inventory' && <AdminInventory />}
            {section === 'import' && <AdminImportVouchers />}
            {section === 'sales' && <AdminSalesView />}
            {section === 'payments' && <AdminPaymentsDebtView initialMode="payments" />}
            {section === 'debts' && <AdminPaymentsDebtView initialMode="debts" />}
            {section === 'statements' && <AdminPaymentsDebtView initialMode="statements" />}
            {section === 'reports' && <AdminReportsView />}
            {section === 'notifications' && <AdminAuditView mode="notifications" />}
            {section === 'audit' && <AdminAuditView mode="audit" />}
            {section === 'settings' && <AdminSettingsView />}
          </Suspense>
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-[#0B111E]/95 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800/80 pb-safe no-print">
        <div className="grid grid-cols-5 h-16 px-1">
          {mobileBottomTabs.map((tab) => {
            const active = tab.id === 'more' ? isMoreSection || mobileMenuOpen : section === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (tab.id === 'more') {
                    setMobileMenuOpen(true);
                  } else {
                    selectSection(tab.id);
                  }
                }}
                className={`relative flex flex-col items-center justify-center gap-1 text-[10px] font-bold transition-colors cursor-pointer ${
                  active
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {active && (
                  <span className="absolute top-0 inset-x-3 h-0.5 rounded-b-full bg-blue-600 dark:bg-blue-400" />
                )}
                <span className="relative">
                  {tab.icon}
                  {tab.badge && tab.badge > 0 ? (
                    <span className="absolute -top-1.5 -left-2 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white font-mono text-[9px] font-extrabold flex items-center justify-center">
                      {tab.badge}
                    </span>
                  ) : null}
                </span>
                <span className="truncate max-w-full">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
