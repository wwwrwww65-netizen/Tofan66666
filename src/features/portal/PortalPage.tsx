import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Phone,
  Shield,
  Store,
  UserPlus,
  Wifi,
  X,
} from 'lucide-react';
import { db } from '../../lib/db';
import { authenticateUser } from '../../services/domainService';
import { mockUserManager } from '../../services/mikrotik/adapters';
import { useAppStore } from '../../store/useAppStore';
import { DemoBanner, PWAInstallButton, ThemeToggle } from '../../components/shared/SharedUI';

type PortalModal = null | 'internet' | 'sales' | 'admin';

export default function PortalPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { currentUser, setSessionUser, addToast } = useAppStore();
  const settings = useLiveQuery(() => db.settings.get('default'));
  const sampleSoldVoucher = useLiveQuery(() =>
    db.vouchers.where('status').equals('SOLD').first(),
  );

  const [modal, setModal] = useState<PortalModal>(null);

  useEffect(() => {
    const openParam = searchParams.get('open');
    if (openParam === 'sales') {
      if (currentUser && (currentUser.role === 'DISTRIBUTOR' || currentUser.role === 'CUSTOMER')) {
        navigate(currentUser.role === 'DISTRIBUTOR' ? '/distributor' : '/customer', { replace: true });
      } else {
        setModal('sales');
      }
    } else if (openParam === 'admin') {
      if (currentUser && currentUser.role === 'ADMIN') {
        navigate('/admin', { replace: true });
      } else {
        setModal('admin');
      }
    }
  }, [searchParams, currentUser, navigate]);

  const [vchUser, setVchUser] = useState('');
  const [vchLoading, setVchLoading] = useState(false);
  const [vchResult, setVchResult] = useState<{
    valid: boolean;
    message: string;
    sessionPreview?: { ip: string; mac: string; profile: string; duration: string; quota: string };
  } | null>(null);

  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showLoginPass, setShowLoginPass] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginLoading, setLoginLoading] = useState(false);

  const networkName = settings?.networkName ?? 'شبكة طوفان الأقصى';

  const openModal = (kind: PortalModal) => {
    setModal(kind);
    setLoginError(null);
    setVchResult(null);
    setLoginUsername('');
    setLoginPassword('');
  };

  const handleVoucherLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setVchLoading(true);
    setVchResult(null);
    try {
      const res = await mockUserManager.validateVoucher(vchUser, '');
      setVchResult(res);
    } finally {
      setVchLoading(false);
    }
  };

  const handleAccountLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginLoading(true);
    setLoginError(null);
    try {
      const allowedRoles =
        modal === 'admin' ? (['ADMIN'] as const) : (['DISTRIBUTOR', 'CUSTOMER'] as const);
      const res = await authenticateUser(loginUsername, loginPassword, [...allowedRoles]);
      if (!res.ok || !res.user) {
        setLoginError(res.error ?? 'تعذر تسجيل الدخول.');
        return;
      }
      setSessionUser(res.user, rememberMe);
      addToast({
        type: 'success',
        title: `مرحباً بك ${res.user.fullName}`,
        message: 'تم تسجيل الدخول بنجاح.',
      });
      setModal(null);
      if (res.user.role === 'ADMIN') navigate('/admin');
      else if (res.user.role === 'DISTRIBUTOR') navigate('/distributor');
      else navigate('/customer');
    } finally {
      setLoginLoading(false);
    }
  };

  const fillDemoAccount = (username: string, roleTarget: 'sales' | 'admin') => {
    setModal(roleTarget);
    setLoginUsername(username);
    setLoginPassword('1234');
    setLoginError(null);
  };

  const goToCurrentDashboard = () => {
    if (!currentUser) return;
    if (currentUser.role === 'ADMIN') navigate('/admin');
    else if (currentUser.role === 'DISTRIBUTOR') navigate('/distributor');
    else navigate('/customer');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#060A13] text-slate-900 dark:text-slate-100">
      <DemoBanner />

      {/* Clean Single-Row Top Header */}
      <header className="sticky top-0 z-30 h-14 sm:h-16 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/85 dark:bg-[#0B111E]/85 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-full flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-700 text-white flex items-center justify-center shrink-0">
              <Wifi className="w-4.5 h-4.5" />
            </div>
            <span className="font-display text-sm sm:text-base font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap truncate">
              {networkName}
            </span>
          </Link>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/"
              className="min-h-[38px] px-3 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">صفحة دخول الشبكة</span>
              <span className="sm:hidden">الشبكة</span>
            </Link>
            <PWAInstallButton />
            <ThemeToggle />
            {currentUser && (
              <button
                type="button"
                onClick={goToCurrentDashboard}
                className="min-h-[38px] px-3.5 text-xs font-bold rounded-xl bg-blue-700 hover:bg-blue-600 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98]"
              >
                لوحتي
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-7 items-stretch">
          {/* Brand Visual Card */}
          <div className="lg:col-span-5 flex flex-col rounded-2xl overflow-hidden border border-slate-200/80 dark:border-slate-800/80 bg-slate-900 text-white">
            <div className="relative h-52 sm:h-64 lg:flex-1 min-h-[220px]">
              <img
                src="/hotspot/adimg/4.jpg"
                alt="بنر شبكة طوفان الأقصى اللاسلكية"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#060A13]/95 via-[#060A13]/45 to-transparent" />
              <div className="absolute bottom-0 inset-x-0 p-5 sm:p-6 space-y-2">
                <div className="text-xs font-semibold text-blue-300">
                  نظام البيع الآلي وإدارة الكروت
                </div>
                <h1 className="font-display text-xl sm:text-2xl font-extrabold leading-snug text-white">
                  بوابة {networkName}
                </h1>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed max-w-md">
                  إدارة الموزعين والعملاء، الشراء الفوري للكروت بالآجل، الطباعة الحرارية، ومتابعة المديونيات من مكان واحد.
                </p>
              </div>
            </div>

            <div className="px-5 py-4 bg-[#0B111E] border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-300">
              <div className="inline-flex items-center gap-2">
                <Phone className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                <span>الدعم الفني:</span>
                <span className="font-mono font-semibold text-white" dir="ltr">
                  {settings?.supportPhone ?? '784000499'}
                </span>
              </div>
              <Link
                to="/"
                className="inline-flex items-center gap-1 text-blue-400 hover:text-blue-300 font-semibold whitespace-nowrap"
              >
                <span>دخول الإنترنت بالكرت</span>
                <ArrowLeft className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          {/* Primary Actions Column */}
          <div className="lg:col-span-7 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] p-5 sm:p-7 flex flex-col justify-between gap-6">
            <div className="space-y-1">
              <h2 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
                اختر الخدمة المطلوبة
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                انتقل مباشرة إلى بوابة البيع الآلي، تسجيل حساب جديد، أو لوحة تحكم الإدارة.
              </p>
            </div>

            {/* 4 Clean Touch-Optimized Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Primary Focal CTA: Distributors & Customers Sales */}
              <button
                type="button"
                onClick={() => openModal('sales')}
                className="group text-right p-4 sm:p-5 rounded-2xl border border-blue-600/20 bg-blue-700 hover:bg-blue-600 text-white transition-all duration-150 active:scale-[0.98] cursor-pointer flex flex-col justify-between gap-4 min-h-[126px]"
              >
                <div className="flex items-center justify-between w-full">
                  <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
                    <Store className="w-5 h-5" />
                  </div>
                  <ArrowLeft className="w-4 h-4 opacity-75 group-hover:-translate-x-0.5 transition-transform" />
                </div>
                <div>
                  <div className="font-display text-base font-extrabold">
                    دخول الموزعين والعملاء
                  </div>
                  <p className="text-xs text-blue-100 mt-1 leading-relaxed">
                    شراء الكروت، طباعة التذاكر، ومتابعة السقف وكشف الحساب
                  </p>
                </div>
              </button>

              {/* Register New Account */}
              <Link
                to="/register"
                className="group text-right p-4 sm:p-5 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 hover:border-teal-500/50 hover:bg-teal-50/40 dark:hover:bg-teal-950/25 transition-all duration-150 active:scale-[0.98] flex flex-col justify-between gap-4 min-h-[126px]"
              >
                <div className="flex items-center justify-between w-full">
                  <div className="w-10 h-10 rounded-xl bg-teal-600 text-white flex items-center justify-center">
                    <UserPlus className="w-5 h-5" />
                  </div>
                  <ArrowLeft className="w-4 h-4 text-slate-400 group-hover:text-teal-600 dark:group-hover:text-teal-400 group-hover:-translate-x-0.5 transition-all" />
                </div>
                <div>
                  <div className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                    تسجيل حساب جديد
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                    تقديم طلب موزع (نقطة بيع) أو عميل عادي للشراء بالآجل
                  </p>
                </div>
              </Link>

              {/* Admin Login */}
              <button
                type="button"
                onClick={() => openModal('admin')}
                className="group text-right p-4 sm:p-5 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 hover:border-slate-400 dark:hover:border-slate-600 hover:bg-slate-100/70 dark:hover:bg-slate-800/70 transition-all duration-150 active:scale-[0.98] cursor-pointer flex flex-col justify-between gap-4 min-h-[126px]"
              >
                <div className="flex items-center justify-between w-full">
                  <div className="w-10 h-10 rounded-xl bg-slate-900 dark:bg-slate-700 text-white flex items-center justify-center">
                    <Shield className="w-5 h-5" />
                  </div>
                  <ArrowLeft className="w-4 h-4 text-slate-400 group-hover:text-slate-900 dark:group-hover:text-white group-hover:-translate-x-0.5 transition-all" />
                </div>
                <div>
                  <div className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                    لوحة الإدارة
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                    الطلبات، سقوف المديونية، رفع الكروت، التحصيلات والتقارير
                  </p>
                </div>
              </button>

              {/* Internet Card Quick Test */}
              <button
                type="button"
                onClick={() => openModal('internet')}
                className="group text-right p-4 sm:p-5 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 hover:border-blue-500/40 hover:bg-blue-50/40 dark:hover:bg-blue-950/25 transition-all duration-150 active:scale-[0.98] cursor-pointer flex flex-col justify-between gap-4 min-h-[126px]"
              >
                <div className="flex items-center justify-between w-full">
                  <div className="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-400 flex items-center justify-center">
                    <Wifi className="w-5 h-5" />
                  </div>
                  <ArrowLeft className="w-4 h-4 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 group-hover:-translate-x-0.5 transition-all" />
                </div>
                <div>
                  <div className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                    فحص ودخول الكرت
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                    اختبار صلاحية رقم الكرت مباشرة أو العودة لصفحة الشبكة
                  </p>
                </div>
              </button>
            </div>

            {/* Quick Demo Autofill Bar */}
            <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800/80 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
                  <KeyRound className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>دخول سريع بحسابات التجربة</span>
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                  كلمة المرور للجميع: 1234
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => fillDemoAccount('admin', 'admin')}
                  className="min-h-[48px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 hover:border-blue-500 text-right transition-colors cursor-pointer active:scale-[0.98]"
                >
                  <div className="text-xs font-bold text-slate-900 dark:text-white">الإدارة</div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">admin</div>
                </button>
                <button
                  type="button"
                  onClick={() => fillDemoAccount('dealer01', 'sales')}
                  className="min-h-[48px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 hover:border-blue-500 text-right transition-colors cursor-pointer active:scale-[0.98]"
                >
                  <div className="text-xs font-bold text-slate-900 dark:text-white">موزع 1</div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">dealer</div>
                </button>
                <button
                  type="button"
                  onClick={() => fillDemoAccount('dealer02', 'sales')}
                  className="min-h-[48px] px-3 py-2 rounded-xl border border-amber-300/80 dark:border-amber-800/80 bg-amber-50/50 dark:bg-amber-950/20 hover:border-amber-500 text-right transition-colors cursor-pointer active:scale-[0.98]"
                >
                  <div className="text-xs font-bold text-slate-900 dark:text-white">موزع (تنبيه 85%)</div>
                  <div className="text-[11px] font-mono text-amber-700 dark:text-amber-400">dealer02</div>
                </button>
                <button
                  type="button"
                  onClick={() => fillDemoAccount('customer01', 'sales')}
                  className="min-h-[48px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 hover:border-blue-500 text-right transition-colors cursor-pointer active:scale-[0.98]"
                >
                  <div className="text-xs font-bold text-slate-900 dark:text-white">عميل عادي</div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">user</div>
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Quiet Clean Footer */}
      <footer className="border-t border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0B111E] py-4 px-4 sm:px-6 text-xs text-slate-500 dark:text-slate-400">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div>جميع الحقوق محفوظة © {new Date().getFullYear()} {networkName}</div>
          <div className="flex items-center gap-2">
            <span>الريال اليمني (YER)</span>
            <span aria-hidden="true">·</span>
            <span>نظام البيع الآلي للموزعين والعملاء</span>
          </div>
        </div>
      </footer>

      {/* Modal 1: Internet Voucher Check (Bottom Sheet on Mobile) */}
      {modal === 'internet' && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-xs sm:p-4">
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#0F1624] border-t sm:border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden pb-safe">
            <div className="sm:hidden w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto mt-3" />
            <div className="px-5 py-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wifi className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                  فحص ودخول الكرت
                </h3>
              </div>
              <button
                type="button"
                onClick={() => openModal(null)}
                className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleVoucherLogin} className="p-5 space-y-4">
              {sampleSoldVoucher && (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-600 dark:text-slate-300 truncate">
                    كرت مباع: <strong className="font-mono" dir="ltr">{sampleSoldVoucher.username}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setVchUser(sampleSoldVoucher.username)}
                    className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 font-bold shrink-0 cursor-pointer"
                  >
                    تعبئة
                  </button>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  رقم الكرت (اسم المستخدم فقط — بدون كلمة مرور)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  value={vchUser}
                  onChange={(e) => setVchUser(e.target.value)}
                  placeholder="780100500001"
                  required
                  className="w-full min-h-[46px] px-4 py-2.5 text-base font-mono tracking-wider rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              {vchResult && (
                <div
                  className={`p-3.5 rounded-xl border text-xs space-y-2 ${
                    vchResult.valid
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                      : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold">
                    {vchResult.valid && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                    <span>{vchResult.message}</span>
                  </div>
                  {vchResult.sessionPreview && (
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-emerald-200 dark:border-emerald-800 font-mono text-[11px]">
                      <div>الباقة: {vchResult.sessionPreview.profile}</div>
                      <div>المدة: {vchResult.sessionPreview.duration}</div>
                      <div>الرصيد: {vchResult.sessionPreview.quota}</div>
                      <div>IP: {vchResult.sessionPreview.ip}</div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={vchLoading}
                  className="flex-1 min-h-[46px] text-sm font-bold rounded-xl bg-blue-700 hover:bg-blue-600 text-white disabled:opacity-60 transition-colors cursor-pointer active:scale-[0.98]"
                >
                  {vchLoading ? 'جاري التحقق...' : 'دخول الإنترنت'}
                </button>
                <Link
                  to="/"
                  className="min-h-[46px] px-4 inline-flex items-center justify-center text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  صفحة الشبكة
                </Link>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2 & 3: Sales / Admin Account Login (Bottom Sheet on Mobile) */}
      {(modal === 'sales' || modal === 'admin') && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-xs sm:p-4">
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#0F1624] border-t sm:border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden pb-safe">
            <div className="sm:hidden w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto mt-3" />
            <div className="px-5 py-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-400 flex items-center justify-center">
                  {modal === 'admin' ? <Shield className="w-4 h-4" /> : <Store className="w-4 h-4" />}
                </div>
                <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                  {modal === 'admin' ? 'تسجيل دخول الإدارة' : 'دخول الموزعين والعملاء'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => openModal(null)}
                className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAccountLogin} className="p-5 space-y-4">
              {/* Quick autofill helper */}
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-slate-500 dark:text-slate-400">تعبئة سريعة:</span>
                {modal === 'admin' ? (
                  <button
                    type="button"
                    onClick={() => fillDemoAccount('admin', 'admin')}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-100 dark:hover:bg-blue-900/50 font-mono text-slate-800 dark:text-slate-200 cursor-pointer"
                  >
                    admin
                  </button>
                ) : (
                  (['dealer01', 'dealer02', 'customer01'] as const).map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => fillDemoAccount(u, 'sales')}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-100 dark:hover:bg-blue-900/50 font-mono text-slate-800 dark:text-slate-200 cursor-pointer"
                    >
                      {u}
                    </button>
                  ))
                )}
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  اسم المستخدم
                </label>
                <input
                  type="text"
                  dir="ltr"
                  autoComplete="username"
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  placeholder={modal === 'admin' ? 'admin' : 'dealer أو user'}
                  required
                  className="w-full min-h-[46px] px-4 py-2.5 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  كلمة المرور
                </label>
                <div className="relative">
                  <input
                    type={showLoginPass ? 'text' : 'password'}
                    dir="ltr"
                    autoComplete="current-password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="1234"
                    required
                    className="w-full min-h-[46px] px-4 py-2.5 pl-11 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPass((s) => !s)}
                    className="absolute left-2 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    aria-label="إظهار أو إخفاء كلمة المرور"
                  >
                    {showLoginPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {modal === 'sales' && (
                <label className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer py-1">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 accent-blue-600 rounded"
                  />
                  <span>تذكرني على هذا الجهاز</span>
                </label>
              )}

              {loginError && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300 font-medium">
                  {loginError}
                </div>
              )}

              <button
                type="submit"
                disabled={loginLoading}
                className="w-full min-h-[48px] text-sm font-bold rounded-xl bg-blue-700 hover:bg-blue-600 text-white disabled:opacity-60 transition-all active:scale-[0.98] cursor-pointer inline-flex items-center justify-center gap-2"
              >
                <span>{loginLoading ? 'جاري التحقق...' : 'دخول إلى النظام'}</span>
                <ArrowLeft className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
