import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Store,
  UserRound,
  Wifi,
} from 'lucide-react';
import {
  identifierToAuthEmail,
  mapFirebaseAuthError,
  registerWithCredentials,
} from '../../lib/firebase';
import { registerNewAccount } from '../../services/domainService';
import { useAppStore } from '../../store/useAppStore';
import { ThemeToggle } from '../../components/shared/SharedUI';

const registerSchema = z
  .object({
    role: z.enum(['DISTRIBUTOR', 'CUSTOMER']),
    fullName: z.string().trim().min(3, 'يرجى إدخال الاسم الكامل (3 أحرف على الأقل)'),
    phone: z
      .string()
      .trim()
      .regex(/^[0-9]{9,12}$/, 'يرجى إدخال رقم جوال صحيح (9 إلى 12 رقماً إنجليزياً)'),
    neighborhood: z.string().trim().min(2, 'يرجى إدخال اسم الحي'),
    username: z
      .string()
      .trim()
      .min(3, 'اسم المستخدم يجب أن يكون 3 أحرف أو أرقام على الأقل')
      .regex(/^[a-zA-Z0-9_.-]+$/, 'اسم المستخدم بالإنجليزية أو أرقام بدون مسافات'),
    password: z.string().min(6, 'كلمة المرور يجب أن تكون 6 أحرف أو أرقام على الأقل'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'كلمتا المرور غير متطابقتين',
  });

export default function RegisterPage() {
  const navigate = useNavigate();
  const { currentUser, logout } = useAppStore();

  const [role, setRole] = useState<'DISTRIBUTOR' | 'CUSTOMER'>('DISTRIBUTOR');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedUser, setSubmittedUser] = useState<{
    fullName: string;
    username: string;
    role: string;
  } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFieldErrors({});
    setSubmitError(null);

    const parsed = registerSchema.safeParse({
      role,
      fullName,
      phone,
      neighborhood,
      username,
      password,
      confirmPassword,
    });

    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!errs[key]) errs[key] = issue.message;
      }
      setFieldErrors(errs);
      return;
    }

    setSubmitting(true);
    try {
      const fbUser = await registerWithCredentials(parsed.data.username, parsed.data.password);
      const authEmail = fbUser.email || identifierToAuthEmail(parsed.data.username);

      const res = await registerNewAccount({
        uid: fbUser.uid,
        email: authEmail,
        role: parsed.data.role,
        fullName: parsed.data.fullName,
        phone: parsed.data.phone,
        neighborhood: parsed.data.neighborhood,
        username: parsed.data.username,
      });

      if (!res.ok) {
        setSubmitError(res.error ?? 'تعذر إرسال طلب التسجيل.');
        return;
      }

      setSubmittedUser({
        fullName: parsed.data.fullName,
        username: parsed.data.username,
        role: parsed.data.role === 'DISTRIBUTOR' ? 'موزع' : 'عميل عادي',
      });
    } catch (err: unknown) {
      setSubmitError(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const goToDashboard = () => {
    if (!currentUser) return;
    if (currentUser.role === 'ADMIN') navigate('/admin');
    else if (currentUser.role === 'DISTRIBUTOR') navigate('/distributor');
    else navigate('/customer');
  };

  const showStatusCard = Boolean(submittedUser || currentUser);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#060A13] text-slate-900 dark:text-slate-100">
      <header className="sticky top-0 z-30 h-14 sm:h-16 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/85 dark:bg-[#0B111E]/85 backdrop-blur-md">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-full flex items-center justify-between gap-4">
          <Link to="/portal" className="flex items-center gap-2.5 text-slate-900 dark:text-white font-display font-extrabold">
            <div className="w-8 h-8 rounded-xl bg-blue-700 text-white flex items-center justify-center shrink-0">
              <Wifi className="w-4 h-4" />
            </div>
            <span className="text-sm sm:text-base whitespace-nowrap">شبكة طوفان الأقصى</span>
          </Link>
          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggle />
            <Link
              to="/portal"
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>بوابة البيع</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-2xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10">
        {showStatusCard ? (
          <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/70 bg-white dark:bg-[#0F1624] p-6 sm:p-8 text-center space-y-5">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              {currentUser?.status === 'ACTIVE' ? (
                <CheckCircle2 className="w-9 h-9" />
              ) : (
                <Clock className="w-9 h-9 text-amber-500" />
              )}
            </div>
            <div className="space-y-1.5">
              <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
                {currentUser?.status === 'ACTIVE'
                  ? 'حسابك مفعل وجاهز للشراء'
                  : 'تم إرسال طلب التسجيل بنجاح'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed max-w-md mx-auto">
                {currentUser?.status === 'ACTIVE'
                  ? 'يمكنك الدخول مباشرة إلى لوحة حسابك لشراء الكروت ومتابعة السقف الائتماني.'
                  : 'حسابك الآن قيد المراجعة لدى إدارة شبكة طوفان الأقصى. فور الموافقة وتحديد سقف المديونية يمكنك الدخول مباشرة باسم المستخدم وكلمة المرور.'}
              </p>
            </div>

            <div className="max-w-sm mx-auto rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 p-4 text-xs space-y-2.5">
              <div className="flex justify-between">
                <span className="text-slate-500">الاسم</span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {submittedUser?.fullName ?? currentUser?.fullName}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">اسم المستخدم</span>
                <span className="font-mono font-bold text-slate-900 dark:text-white" dir="ltr">
                  {submittedUser?.username ?? currentUser?.username}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
                <span className="text-slate-500">الحالة</span>
                <span
                  className={`font-bold ${
                    currentUser?.status === 'ACTIVE'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {currentUser?.status === 'ACTIVE' ? 'نشط ومعتمد' : 'قيد المراجعة'}
                </span>
              </div>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-2.5">
              {currentUser?.status === 'ACTIVE' ? (
                <button
                  type="button"
                  onClick={goToDashboard}
                  className="w-full sm:w-auto min-h-[46px] px-6 inline-flex items-center justify-center gap-2 text-xs font-bold rounded-xl bg-blue-700 hover:bg-blue-600 text-white cursor-pointer"
                >
                  <span>الدخول إلى لوحتي</span>
                  <ArrowLeft className="w-4 h-4" />
                </button>
              ) : (
                <Link
                  to="/portal"
                  className="w-full sm:w-auto min-h-[46px] px-6 inline-flex items-center justify-center text-xs font-bold rounded-xl bg-blue-700 hover:bg-blue-600 text-white"
                >
                  العودة إلى بوابة البيع
                </Link>
              )}
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  setSubmittedUser(null);
                }}
                className="w-full sm:w-auto min-h-[46px] px-5 inline-flex items-center justify-center text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                تسجيل حساب آخر
              </button>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] p-5 sm:p-8 space-y-6">
            <div className="space-y-1 pb-4 border-b border-slate-100 dark:border-slate-800">
              <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
                إنشاء حساب جديد
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                اختر نوع الحساب وأدخل بياناتك واسم المستخدم وكلمة المرور ليتم إرسال طلبك للإدارة فوراً.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              {/* Role Selector */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setRole('DISTRIBUTOR')}
                  className={`p-4 rounded-2xl border text-right transition-all cursor-pointer space-y-2 ${
                    role === 'DISTRIBUTOR'
                      ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/35 ring-1 ring-blue-600/20'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                      role === 'DISTRIBUTOR'
                        ? 'bg-blue-700 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                    }`}
                  >
                    <Store className="w-4.5 h-4.5" />
                  </div>
                  <div>
                    <div className="font-display text-sm font-extrabold">موزع / بقالة</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      نقطة بيع كروت بسقف مرتفع
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setRole('CUSTOMER')}
                  className={`p-4 rounded-2xl border text-right transition-all cursor-pointer space-y-2 ${
                    role === 'CUSTOMER'
                      ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/35 ring-1 ring-teal-600/20'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                      role === 'CUSTOMER'
                        ? 'bg-teal-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                    }`}
                  >
                    <UserRound className="w-4.5 h-4.5" />
                  </div>
                  <div>
                    <div className="font-display text-sm font-extrabold">عميل عادي</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      شراء كروت شخصية بالآجل
                    </div>
                  </div>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5 sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    الاسم الكامل {role === 'DISTRIBUTOR' ? '(اسم المحل / الموزع)' : ''}
                  </label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={role === 'DISTRIBUTOR' ? 'مثال: بقالة البركة - علي محمد' : 'مثال: محمد أحمد صالح'}
                    className="w-full min-h-[46px] px-4 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  {fieldErrors.fullName && <p className="text-xs text-red-600 dark:text-red-400">{fieldErrors.fullName}</p>}
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    رقم الجوال
                  </label>
                  <input
                    type="tel"
                    inputMode="tel"
                    dir="ltr"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/\s+/g, ''))}
                    placeholder="771234567"
                    className="w-full min-h-[46px] px-4 py-2.5 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  {fieldErrors.phone && <p className="text-xs text-red-600 dark:text-red-400">{fieldErrors.phone}</p>}
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    اسم الحي
                  </label>
                  <input
                    type="text"
                    value={neighborhood}
                    onChange={(e) => setNeighborhood(e.target.value)}
                    placeholder="مثال: حي السبعين"
                    className="w-full min-h-[46px] px-4 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  {fieldErrors.neighborhood && (
                    <p className="text-xs text-red-600 dark:text-red-400">{fieldErrors.neighborhood}</p>
                  )}
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    اسم المستخدم للدخول (بالإنجليزية أو رقم الجوال بدون مسافات)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value.replace(/\s+/g, ''))}
                    placeholder="مثال: dealer01 أو 771234567"
                    className="w-full min-h-[46px] px-4 py-2.5 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  {fieldErrors.username && <p className="text-xs text-red-600 dark:text-red-400">{fieldErrors.username}</p>}
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    كلمة المرور
                  </label>
                  <div className="relative">
                    <input
                      type={showPass ? 'text' : 'password'}
                      dir="ltr"
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="6 أحرف أو أرقام فأكثر"
                      className="w-full min-h-[46px] px-4 pl-10 py-2.5 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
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
                  {fieldErrors.password && <p className="text-xs text-red-600 dark:text-red-400">{fieldErrors.password}</p>}
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    تأكيد كلمة المرور
                  </label>
                  <input
                    type={showPass ? 'text' : 'password'}
                    dir="ltr"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="أعد كتابة كلمة المرور"
                    className="w-full min-h-[46px] px-4 py-2.5 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  {fieldErrors.confirmPassword && (
                    <p className="text-xs text-red-600 dark:text-red-400">{fieldErrors.confirmPassword}</p>
                  )}
                </div>
              </div>

              {submitError && (
                <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300 font-medium leading-relaxed">
                  {submitError}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] text-sm font-bold rounded-xl bg-blue-700 hover:bg-blue-600 text-white disabled:opacity-60 transition-all active:scale-[0.98] cursor-pointer"
              >
                {submitting ? 'جاري إنشاء الحساب...' : 'إرسال طلب التسجيل للمراجعة'}
              </button>

              <div className="text-center text-xs text-slate-500 dark:text-slate-400">
                لديك حساب بالفعل؟{' '}
                <Link to="/portal?open=sales" className="font-bold text-blue-600 dark:text-blue-400 hover:underline">
                  تسجيل الدخول الآن
                </Link>
              </div>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
