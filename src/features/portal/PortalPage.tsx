import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  LogOut,
  Phone,
  Shield,
  Store,
  UserPlus,
  Wifi,
  X,
} from 'lucide-react';
import { useSystemSettings } from '../../hooks/useFirestoreData';
import { SYNTHETIC_EMAIL_DOMAIN } from '../../lib/firebase';
import { checkHotspotVoucherLocal } from '../../services/domainService';
import { useAppStore } from '../../store/useAppStore';
import { PWAInstallButton, ThemeToggle } from '../../components/shared/SharedUI';
import { getRoleLabel } from '../../utils/format';

type PortalModal = null | 'internet' | 'sales' | 'admin';

export default function PortalPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const {
    firebaseUser,
    currentUser,
    authHydrated,
    signingIn,
    loginWithPassword,
    loginWithGoogle,
    logout,
    addToast,
  } = useAppStore();
  const settings = useSystemSettings(Boolean(firebaseUser));

  const [modal, setModal] = useState<PortalModal>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [loginUser, setLoginUser] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [showPass, setShowPass] = useState(false);

  const [vchUser, setVchUser] = useState('');
  const [vchResult, setVchResult] = useState<{
    valid: boolean;
    message: string;
    profile?: string;
  } | null>(null);

  useEffect(() => {
    const openParam = searchParams.get('open');
    if (!authHydrated) return;
    if (openParam === 'sales') {
      if (
        currentUser &&
        currentUser.status === 'ACTIVE' &&
        (currentUser.role === 'DISTRIBUTOR' || currentUser.role === 'CUSTOMER')
      ) {
        navigate(currentUser.role === 'DISTRIBUTOR' ? '/distributor' : '/customer', { replace: true });
      } else {
        setModal('sales');
      }
    } else if (openParam === 'admin') {
      if (currentUser && currentUser.status === 'ACTIVE' && currentUser.role === 'ADMIN') {
        navigate('/admin', { replace: true });
      } else {
        setModal('admin');
      }
    }
  }, [searchParams, currentUser, authHydrated, navigate]);

  const networkName = settings.networkName || 'شبكة طوفان الأقصى';

  const openModal = (kind: PortalModal) => {
    setAuthError(null);
    setVchResult(null);
    setLoginPass('');
    setShowPass(false);

    if (kind === 'sales' && currentUser && currentUser.status === 'ACTIVE') {
      if (currentUser.role === 'DISTRIBUTOR') {
        navigate('/distributor');
        return;
      }
      if (currentUser.role === 'CUSTOMER') {
        navigate('/customer');
        return;
      }
    }

    if (kind === 'admin' && currentUser && currentUser.status === 'ACTIVE' && currentUser.role === 'ADMIN') {
      navigate('/admin');
      return;
    }

    setModal(kind);
  };

  const handleVoucherCheck = (e: React.FormEvent) => {
    e.preventDefault();
    const res = checkHotspotVoucherLocal(vchUser);
    setVchResult({ valid: res.valid, message: res.message, profile: res.profile });
  };

  const routeAfterSignIn = (user: typeof currentUser, mode: 'sales' | 'admin') => {
    if (!user) {
      setAuthError('لم يتم العثور على ملف هذا الحساب. يرجى إنشاء حساب جديد أولاً.');
      return;
    }
    if (user.status === 'PENDING') {
      setAuthError('حسابك قيد المراجعة لدى الإدارة. سيتم تفعيله فور الموافقة وتحديد السقف الائتماني.');
      return;
    }
    if (user.status === 'REJECTED') {
      setAuthError(`تم رفض طلب التسجيل: ${user.rejectedReason || 'يرجى التواصل مع الإدارة.'}`);
      return;
    }
    if (user.status === 'SUSPENDED') {
      setAuthError(`الحساب موقوف مؤقتاً: ${user.suspendedReason || 'يرجى التواصل مع الإدارة.'}`);
      return;
    }
    if (mode === 'admin' && user.role !== 'ADMIN') {
      setAuthError('هذا الحساب لا يملك صلاحيات الإدارة.');
      return;
    }

    addToast({ type: 'success', title: `مرحباً بك، ${user.fullName}` });
    setModal(null);
    if (user.role === 'ADMIN') navigate('/admin');
    else if (user.role === 'DISTRIBUTOR') navigate('/distributor');
    else navigate('/customer');
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginUser.trim() || !loginPass) {
      setAuthError('يرجى إدخال اسم المستخدم وكلمة المرور.');
      return;
    }
    setAuthError(null);
    const res = await loginWithPassword(loginUser, loginPass);
    if (!res.ok) {
      setAuthError(res.error ?? 'اسم المستخدم أو كلمة المرور غير صحيحة.');
      return;
    }
    routeAfterSignIn(res.user ?? null, modal === 'admin' ? 'admin' : 'sales');
  };

  const handleGoogleAdminSignIn = async () => {
    setAuthError(null);
    const res = await loginWithGoogle();
    if (!res.ok) {
      setAuthError(res.error ?? 'تعذر تسجيل الدخول بحساب Google.');
      return;
    }
    routeAfterSignIn(res.user ?? null, 'admin');
  };

  const goToCurrentDashboard = () => {
    if (!currentUser || currentUser.status !== 'ACTIVE') return;
    if (currentUser.role === 'ADMIN') navigate('/admin');
    else if (currentUser.role === 'DISTRIBUTOR') navigate('/distributor');
    else navigate('/customer');
  };

  const formatDisplayIdentity = (email?: string | null, username?: string) => {
    if (username && email?.endsWith(`@${SYNTHETIC_EMAIL_DOMAIN}`)) {
      return `@${username}`;
    }
    return email || username || '';
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#060A13] text-slate-900 dark:text-slate-100">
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
            {currentUser && currentUser.status === 'ACTIVE' && (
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
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-10 space-y-5">
        {/* Live Account Status Strip when signed in */}
        {authHydrated && firebaseUser && currentUser && (
          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            {currentUser.status === 'ACTIVE' ? (
              <>
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                      مرحباً بك، {currentUser.fullName}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {getRoleLabel(currentUser.role)} ·{' '}
                      <span className="font-mono" dir="ltr">
                        {formatDisplayIdentity(currentUser.email, currentUser.username)}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={goToCurrentDashboard}
                    className="min-h-[42px] px-4 text-xs font-bold rounded-xl bg-blue-700 hover:bg-blue-600 text-white inline-flex items-center gap-2 cursor-pointer"
                  >
                    <span>الدخول إلى لوحة التحكم</span>
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void logout()}
                    className="min-h-[42px] px-3 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 cursor-pointer"
                    title="تسجيل الخروج"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                </div>
              </>
            ) : currentUser.status === 'PENDING' ? (
              <>
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                      حسابك ({currentUser.fullName}) قيد المراجعة
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      سيتم تفعيل لوحة الشراء فور اعتماد طلبك وتحديد السقف الائتماني من الإدارة.
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="min-h-[40px] px-3.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer self-start sm:self-center"
                >
                  تسجيل الخروج
                </button>
              </>
            ) : (
              <>
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                      {currentUser.status === 'SUSPENDED' ? 'تم إيقاف الحساب مؤقتاً' : 'تم رفض طلب التسجيل'}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {currentUser.suspendedReason || currentUser.rejectedReason || 'يرجى التواصل مع إدارة الشبكة.'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="min-h-[40px] px-3.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer self-start sm:self-center"
                >
                  تسجيل الخروج
                </button>
              </>
            )}
          </div>
        )}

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
                  إدارة الموزعين والعملاء، الشراء الفوري للكروت بالآجل، الطباعة الحرارية، ومتابعة المديونيات سحابياً من أي جهاز.
                </p>
              </div>
            </div>

            <div className="px-5 py-4 bg-[#0B111E] border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-300">
              <div className="inline-flex items-center gap-2">
                <Phone className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                <span>الدعم الفني:</span>
                <span className="font-mono font-semibold text-white" dir="ltr">
                  {settings.supportPhone}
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
                سجّل الدخول باسم المستخدم وكلمة المرور للوصول إلى بوابة الشراء الآلي أو أنشئ حساباً جديداً خلال ثوانٍ.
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
                    التحقق من رقم الكرت أو العودة لصفحة الشبكة لتسجيل الدخول
                  </p>
                </div>
              </button>
            </div>

            <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>مزامنة لحظية لجميع الحسابات والكروت بين الإدارة والموزعين والعملاء.</span>
              <Link
                to="/register"
                className="font-bold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
              >
                ليس لديك حساب؟ سجّل الآن
              </Link>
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

      {/* Modal 1: Internet Voucher Check */}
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

            <form onSubmit={handleVoucherCheck} className="p-5 space-y-4">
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
                  className={`p-3.5 rounded-xl border text-xs space-y-1 ${
                    vchResult.valid
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                      : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                  }`}
                >
                  <div className="flex items-start gap-2 font-bold leading-relaxed">
                    {vchResult.valid && <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />}
                    <span>{vchResult.message}</span>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  className="flex-1 min-h-[46px] text-sm font-bold rounded-xl bg-blue-700 hover:bg-blue-600 text-white transition-colors cursor-pointer active:scale-[0.98]"
                >
                  فحص رقم الكرت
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

      {/* Modal 2 & 3: Username & Password Login for Sales / Admin */}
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

            <div className="p-5 space-y-4">
              <form onSubmit={handlePasswordSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {modal === 'admin' ? 'اسم المستخدم أو البريد الإلكتروني' : 'اسم المستخدم'}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    autoComplete="username"
                    value={loginUser}
                    onChange={(e) => setLoginUser(e.target.value)}
                    placeholder={modal === 'admin' ? 'admin' : 'dealer01'}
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
                      type={showPass ? 'text' : 'password'}
                      dir="ltr"
                      autoComplete="current-password"
                      value={loginPass}
                      onChange={(e) => setLoginPass(e.target.value)}
                      placeholder="••••••"
                      required
                      className="w-full min-h-[46px] px-4 pl-10 py-2.5 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      aria-label="إظهار أو إخفاء كلمة المرور"
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {authError && (
                  <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300 font-medium leading-relaxed">
                    {authError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={signingIn}
                  className="w-full min-h-[48px] text-sm font-bold rounded-xl bg-blue-700 hover:bg-blue-600 text-white disabled:opacity-60 transition-all active:scale-[0.98] cursor-pointer"
                >
                  {signingIn ? 'جاري التحقق...' : 'تسجيل الدخول'}
                </button>
              </form>

              {modal === 'admin' ? (
                <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800 space-y-2.5">
                  <div className="text-center text-[11px] text-slate-500 dark:text-slate-400">
                    أو الدخول المباشر لحساب المدير الرئيسي
                  </div>
                  <button
                    type="button"
                    disabled={signingIn}
                    onClick={() => void handleGoogleAdminSignIn()}
                    className="w-full min-h-[44px] text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 disabled:opacity-60 cursor-pointer inline-flex items-center justify-center gap-2"
                  >
                    <Shield className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <span>دخول الإدارة بحساب Google</span>
                  </button>
                </div>
              ) : (
                <div className="text-center text-xs text-slate-500 dark:text-slate-400 pt-1">
                  موزع أو عميل جديد؟{' '}
                  <Link
                    to="/register"
                    onClick={() => setModal(null)}
                    className="font-bold text-teal-600 dark:text-teal-400 hover:underline"
                  >
                    سجّل حساباً جديداً من هنا
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
