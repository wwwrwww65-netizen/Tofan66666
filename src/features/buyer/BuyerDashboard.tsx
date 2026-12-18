import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  Copy,
  CreditCard,
  FileText,
  Home,
  LogOut,
  Printer,
  Search,
  Share2,
  ShoppingCart,
  Ticket,
  UserRound,
  Wallet,
  Wifi,
} from 'lucide-react';
import { db } from '../../lib/db';
import { purchaseVoucher, updateUserProfile } from '../../services/domainService';
import { useAppStore } from '../../store/useAppStore';
import {
  DemoBanner,
  NotificationBell,
  PWAInstallButton,
  StatementTable,
  ThemeToggle,
  VoucherTicketModal,
} from '../../components/shared/SharedUI';
import { VOUCHER_CATEGORIES, type Transaction, type User, type Voucher, type VoucherCategory } from '../../types/models';
import {
  buildWhatsAppVoucherUrl,
  formatDateTime,
  formatNumber,
  formatYER,
  generateId,
  getAvailableCredit,
  getCreditUsagePercent,
  getPaymentMethodLabel,
  getRoleLabel,
  getUserStatusLabel,
} from '../../utils/format';

type BuyerTab = 'overview' | 'buy' | 'vouchers' | 'purchases' | 'payments' | 'statement' | 'profile';

export default function BuyerDashboard({ mode }: { mode: 'DISTRIBUTOR' | 'CUSTOMER' }) {
  const navigate = useNavigate();
  const { currentUser, logout, refreshCurrentUser, addToast } = useAppStore();
  const [activeTab, setActiveTab] = useState<BuyerTab>('overview');
  const [confirmCategory, setConfirmCategory] = useState<VoucherCategory | null>(null);
  const [purchasing, setPurchasing] = useState(false);
  const [ticketModal, setTicketModal] = useState<{ voucher: Voucher; tx?: Transaction } | null>(null);
  const [voucherSearch, setVoucherSearch] = useState('');

  // Live data from IndexedDB
  const liveUser = useLiveQuery(
    () => (currentUser ? db.users.get(currentUser.id) : undefined),
    [currentUser?.id],
  );
  const user: User | undefined = liveUser ?? currentUser ?? undefined;

  const settings = useLiveQuery(() => db.settings.get('default'));
  const allAvailableVouchers = useLiveQuery(() =>
    db.vouchers.where('status').equals('AVAILABLE').toArray(),
  );
  const myVouchers = useLiveQuery(
    () =>
      user
        ? db.vouchers
            .where('soldToUserId')
            .equals(user.id)
            .toArray()
            .then((rows) => rows.sort((a, b) => (b.soldAt ?? '').localeCompare(a.soldAt ?? '')))
        : [],
    [user?.id],
  );
  const myTransactions = useLiveQuery(
    () =>
      user
        ? db.transactions
            .where('userId')
            .equals(user.id)
            .toArray()
            .then((rows) => rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)))
        : [],
    [user?.id],
  );

  // Profile form state
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editNeighborhood, setEditNeighborhood] = useState('');
  const [profileInitialized, setProfileInitialized] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  if (user && !profileInitialized) {
    setEditName(user.fullName);
    setEditPhone(user.phone);
    setEditNeighborhood(user.neighborhood);
    setProfileInitialized(true);
  }

  const stockByCategory = useMemo(() => {
    const counts: Record<VoucherCategory, number> = { 100: 0, 200: 0, 300: 0, 500: 0, 1000: 0 };
    for (const v of allAvailableVouchers ?? []) {
      counts[v.category] = (counts[v.category] ?? 0) + 1;
    }
    return counts;
  }, [allAvailableVouchers]);

  const myPurchases = useMemo(
    () => (myTransactions ?? []).filter((t) => t.type === 'SALE'),
    [myTransactions],
  );
  const myPayments = useMemo(
    () => (myTransactions ?? []).filter((t) => t.type === 'PAYMENT'),
    [myTransactions],
  );

  const filteredVouchers = useMemo(() => {
    const q = voucherSearch.trim().toLowerCase();
    const list = myVouchers ?? [];
    if (!q) return list;
    return list.filter(
      (v) =>
        v.username.toLowerCase().includes(q) ||
        String(v.category).includes(q) ||
        (v.saleTransactionId ?? '').toLowerCase().includes(q),
    );
  }, [myVouchers, voucherSearch]);

  if (!user) return null;

  const availableCredit = getAvailableCredit(user.creditLimit, user.outstandingDebt);
  const usagePct = getCreditUsagePercent(user.creditLimit, user.outstandingDebt);
  const networkName = settings?.networkName ?? 'شبكة طوفان الأقصى';

  const navItems: Array<{ id: BuyerTab; label: string; icon: React.ReactNode }> =
    mode === 'DISTRIBUTOR'
      ? [
          { id: 'overview', label: 'الرئيسية', icon: <Home className="w-4 h-4" /> },
          { id: 'buy', label: 'شراء كروت الإنترنت', icon: <ShoppingCart className="w-4 h-4" /> },
          { id: 'vouchers', label: 'أكواد الكروت', icon: <Ticket className="w-4 h-4" /> },
          { id: 'purchases', label: 'سجل المشتريات', icon: <CreditCard className="w-4 h-4" /> },
          { id: 'payments', label: 'عمليات السداد', icon: <Wallet className="w-4 h-4" /> },
          { id: 'statement', label: 'كشف الحساب', icon: <FileText className="w-4 h-4" /> },
          { id: 'profile', label: 'حسابي', icon: <UserRound className="w-4 h-4" /> },
        ]
      : [
          { id: 'overview', label: 'الرئيسية', icon: <Home className="w-4 h-4" /> },
          { id: 'buy', label: 'شراء كرت', icon: <ShoppingCart className="w-4 h-4" /> },
          { id: 'vouchers', label: 'كروتي', icon: <Ticket className="w-4 h-4" /> },
          { id: 'purchases', label: 'مشترياتي', icon: <CreditCard className="w-4 h-4" /> },
          { id: 'statement', label: 'كشف الحساب', icon: <FileText className="w-4 h-4" /> },
          { id: 'profile', label: 'حسابي', icon: <UserRound className="w-4 h-4" /> },
        ];

  const handleConfirmPurchase = async () => {
    if (!confirmCategory || purchasing) return;
    setPurchasing(true);
    try {
      const idempotencyKey = generateId('IDEMP');
      const result = await purchaseVoucher(user, confirmCategory, idempotencyKey);
      await refreshCurrentUser();
      setConfirmCategory(null);
      setTicketModal({ voucher: result.voucher, tx: result.transaction });
      addToast({
        type: 'success',
        title: `تم إصدار كرت فئة ${confirmCategory} ريال`,
        message: `رقم الكرت: ${result.voucher.username}`,
      });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'تعذر إتمام عملية الشراء',
        message: err instanceof Error ? err.message : 'حدث خطأ غير متوقع.',
      });
      setConfirmCategory(null);
    } finally {
      setPurchasing(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateUserProfile(user, user.id, {
        fullName: editName,
        phone: editPhone,
        neighborhood: editNeighborhood,
      });
      await refreshCurrentUser();
      addToast({ type: 'success', title: 'تم تحديث بيانات الحساب بنجاح' });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'تعذر حفظ التعديلات',
        message: err instanceof Error ? err.message : '',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const handleCopyCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    addToast({ type: 'info', title: 'تم نسخ رقم الكرت', message: code });
  };

  const renderWalletHero = () => {
    const barColor =
      usagePct >= 100
        ? 'bg-red-500'
        : usagePct >= 80
          ? 'bg-amber-400'
          : 'bg-emerald-400';

    return (
      <div className="rounded-2xl bg-slate-900 dark:bg-[#0D1628] text-white border border-slate-800 p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-medium text-slate-400">
              الرصيد المتاح للشراء
            </div>
            <div className="font-mono text-3xl sm:text-4xl font-extrabold tracking-tight text-emerald-400 tabular-nums">
              {formatYER(availableCredit)}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to="/"
              className="min-h-[38px] px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-xl bg-white/10 hover:bg-white/15 text-white transition-colors whitespace-nowrap"
            >
              <Wifi className="w-3.5 h-3.5 text-blue-300" />
              <span>دخول الشبكة</span>
            </Link>
          </div>
        </div>

        {/* 3 Clear Financial Summary Columns */}
        <div className="grid grid-cols-3 gap-3 pt-4 border-t border-white/10">
          <div>
            <div className="text-[11px] text-slate-400">رصيد السقف</div>
            <div className="font-mono text-sm sm:text-base font-bold text-white tabular-nums mt-0.5">
              {formatYER(user.creditLimit)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">مسحوباتك (المديونية)</div>
            <div className="font-mono text-sm sm:text-base font-bold text-rose-400 tabular-nums mt-0.5">
              {formatYER(user.outstandingDebt)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">نسبة الاستهلاك</div>
            <div
              className={`font-mono text-sm sm:text-base font-bold tabular-nums mt-0.5 ${
                usagePct >= 100
                  ? 'text-red-400'
                  : usagePct >= 80
                    ? 'text-amber-400'
                    : 'text-emerald-400'
              }`}
            >
              {usagePct}%
            </div>
          </div>
        </div>

        {/* Integrated Credit Meter */}
        <div className="space-y-2">
          <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
            <div
              className={`h-full rounded-full transition-[width] duration-300 ${barColor}`}
              style={{ width: `${Math.min(100, usagePct)}%` }}
            />
          </div>
          {usagePct >= 80 && (
            <div className="flex items-center gap-2 text-xs text-amber-300 font-medium">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>
                {usagePct >= 100
                  ? 'وصلت إلى 100% من السقف المعتمد — يرجى السداد للإدارة لاستئناف الشراء.'
                  : 'تنبيه: قارب رصيدك المتاح على الانتهاء (تجاوزت 80% من السقف).'}
              </span>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderBuyGrid = () => (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="font-display text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
            شراء كرت إنترنت فوري
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            اضغط على الفئة لإصدار كرت برقم مباشر للطباعة أو الإرسال عبر واتساب
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3">
        {VOUCHER_CATEGORIES.map((item) => {
          const stock = stockByCategory[item.category] ?? 0;
          const outOfStock = stock <= 0;
          const overCredit = availableCredit < item.price;
          const disabled = outOfStock || overCredit || user.status !== 'ACTIVE';

          return (
            <div
              key={item.category}
              className="rounded-2xl border border-slate-200/90 dark:border-slate-800/90 bg-white dark:bg-[#0F1624] p-4 flex flex-col justify-between gap-4 hover:border-blue-500/40 transition-colors"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {item.label}
                  </span>
                  <span
                    className={`text-[11px] font-mono font-semibold tabular-nums ${
                      outOfStock ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {outOfStock ? 'نفد' : `${formatNumber(stock)} متاح`}
                  </span>
                </div>

                <div>
                  <div className="font-mono text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums tracking-tight">
                    {formatNumber(item.price)}
                    <span className="text-xs font-sans font-semibold text-slate-500 dark:text-slate-400 mr-1">
                      ريال
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    {item.duration} · {item.quota}
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={disabled}
                onClick={() => setConfirmCategory(item.category)}
                className={`w-full min-h-[44px] text-xs font-bold rounded-xl transition-all active:scale-[0.98] ${
                  disabled
                    ? 'bg-slate-100 dark:bg-slate-800/80 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                    : 'bg-blue-700 hover:bg-blue-600 text-white cursor-pointer'
                }`}
              >
                {outOfStock ? 'غير متوفر' : overCredit ? 'الرصيد لا يكفي' : 'شراء الكرت'}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#060A13] text-slate-900 dark:text-slate-100 pb-20 lg:pb-0">
      <DemoBanner onResetComplete={() => navigate('/')} />

      {/* Compact Sticky Top Header */}
      <header className="h-14 sm:h-16 px-4 sm:px-6 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/85 dark:bg-[#0B111E]/85 backdrop-blur-md flex items-center justify-between gap-3 sticky top-0 z-30 no-print">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-blue-700 text-white flex items-center justify-center shrink-0">
            <Wifi className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-sm font-extrabold text-slate-900 dark:text-white truncate">
              {mode === 'DISTRIBUTOR' ? 'لوحة الموزع' : 'لوحة العميل'}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {user.fullName}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <PWAInstallButton />
          <NotificationBell user={user} />
          <ThemeToggle />
          <button
            type="button"
            onClick={handleLogout}
            className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 sm:px-3 text-xs font-semibold rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-red-50 hover:text-red-700 hover:border-red-200 dark:hover:bg-red-950/40 dark:hover:text-red-300 transition-colors cursor-pointer whitespace-nowrap"
            aria-label="تسجيل الخروج"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">خروج</span>
          </button>
        </div>
      </header>

      <div className="flex-1 flex min-h-0">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex w-64 border-l border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0B111E] flex-col justify-between p-4 shrink-0 no-print">
          <div className="space-y-4">
            <nav className="space-y-1">
              {navItems.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`w-full min-h-[42px] flex items-center gap-3 px-3.5 text-sm font-semibold rounded-xl transition-colors cursor-pointer ${
                      active
                        ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    {item.icon}
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800 space-y-2.5">
            <Link
              to="/"
              className="w-full min-h-[40px] flex items-center gap-2.5 px-3.5 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50/70 dark:bg-blue-950/30 hover:bg-blue-100/80 dark:hover:bg-blue-950/50 rounded-xl transition-colors"
            >
              <Wifi className="w-4 h-4" />
              <span>صفحة دخول الشبكة</span>
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full min-h-[40px] flex items-center gap-2.5 px-3.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-xl transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>تسجيل الخروج</span>
            </button>
          </div>
        </aside>

        {/* Main Viewport */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto space-y-6">
          {/* Overview Tab */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {renderWalletHero()}
              {renderBuyGrid()}

              {/* Recent Issued Vouchers Preview */}
              {(myVouchers ?? []).length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                      آخر الكروت المشتراة
                    </h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab('vouchers')}
                      className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      عرض الكل ({formatNumber((myVouchers ?? []).length)})
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {(myVouchers ?? []).slice(0, 4).map((v) => (
                      <div
                        key={v.id}
                        className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] p-4 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-bold text-blue-700 dark:text-blue-400 tabular-nums">
                              {formatYER(v.price)}
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="text-[11px] text-slate-500 tabular-nums truncate">
                              {v.soldAt ? formatDateTime(v.soldAt) : '—'}
                            </span>
                          </div>
                          <div className="font-mono text-base font-extrabold text-slate-900 dark:text-white tracking-wider select-all" dir="ltr">
                            {v.username}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleCopyCode(v.username)}
                            className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            title="نسخ رقم الكرت"
                          >
                            <Copy className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setTicketModal({ voucher: v })}
                            className="w-10 h-10 rounded-xl bg-slate-900 dark:bg-blue-600 text-white flex items-center justify-center hover:bg-slate-800 dark:hover:bg-blue-500 cursor-pointer"
                            title="طباعة التذكرة"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Buy Tab */}
          {activeTab === 'buy' && (
            <div className="space-y-6">
              {renderWalletHero()}
              {renderBuyGrid()}
            </div>
          )}

          {/* Vouchers Tab */}
          {activeTab === 'vouchers' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                    {mode === 'DISTRIBUTOR' ? 'أكواد الكروت المباعة' : 'سجل كروتي'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    إجمالي الكروت: {formatNumber(filteredVouchers.length)} كرت
                  </p>
                </div>
                <div className="relative w-full sm:w-72">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={voucherSearch}
                    onChange={(e) => setVoucherSearch(e.target.value)}
                    placeholder="بحث برقم الكرت أو الفئة..."
                    className="w-full min-h-[42px] pr-10 pl-3.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1624]"
                  />
                </div>
              </div>

              {filteredVouchers.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1624] p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  لا توجد كروت مطابقة للبحث.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {filteredVouchers.map((v) => (
                    <div
                      key={v.id}
                      className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] p-4 space-y-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-extrabold text-blue-700 dark:text-blue-400 tabular-nums">
                          {formatYER(v.price)}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {v.soldAt ? formatDateTime(v.soldAt) : '—'}
                        </span>
                      </div>

                      <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 p-3.5 flex items-center justify-between gap-2">
                        <div>
                          <div className="text-[11px] text-slate-500">رقم الكرت (بدون كلمة مرور)</div>
                          <div className="font-mono font-extrabold text-base text-slate-900 dark:text-white tracking-wider select-all mt-0.5" dir="ltr">
                            {v.username}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyCode(v.username)}
                          className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                          title="نسخ رقم الكرت"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setTicketModal({ voucher: v })}
                          className="min-h-[42px] inline-flex items-center justify-center gap-1.5 text-xs font-bold rounded-xl bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 cursor-pointer active:scale-[0.98]"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>طباعة</span>
                        </button>
                        <a
                          href={buildWhatsAppVoucherUrl({
                            networkName,
                            category: v.category,
                            price: v.price,
                            username: v.username,
                            password: '',
                            transactionId: v.saleTransactionId ?? v.id,
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[42px] inline-flex items-center justify-center gap-1.5 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white active:scale-[0.98]"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          <span>واتساب</span>
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Purchases Tab */}
          {activeTab === 'purchases' && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">سجل مشترياتي</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {formatNumber(myPurchases.length)} عملية · المجموع: {formatYER(myPurchases.reduce((acc, t) => acc + t.amount, 0))}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] overflow-hidden">
                {myPurchases.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">لا توجد مشتريات بعد.</div>
                ) : (
                  <>
                    {/* Mobile list */}
                    <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                      {myPurchases.map((tx) => (
                        <div key={tx.id} className="p-4 flex items-center justify-between gap-3">
                          <div className="min-w-0 space-y-0.5">
                            <div className="text-xs font-bold text-slate-900 dark:text-white">
                              فئة {tx.voucherCategory ?? tx.amount} ريال
                            </div>
                            <div className="font-mono text-xs text-slate-600 dark:text-slate-300" dir="ltr">
                              {tx.voucherUsername ?? '—'}
                            </div>
                            <div className="text-[11px] text-slate-400 tabular-nums">
                              {formatDateTime(tx.createdAt)}
                            </div>
                          </div>
                          <div className="text-left font-mono tabular-nums shrink-0">
                            <div className="text-xs font-extrabold text-red-600 dark:text-red-400">
                              {formatYER(tx.amount)}
                            </div>
                            <div className="text-[10px] text-slate-500 mt-0.5">
                              المديونية: {formatYER(tx.debtAfter)}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Desktop table */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-right text-xs">
                        <thead className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <tr>
                            <th className="py-3 px-4 font-semibold">رقم العملية</th>
                            <th className="py-3 px-4 font-semibold">التاريخ</th>
                            <th className="py-3 px-4 font-semibold">الفئة</th>
                            <th className="py-3 px-4 font-semibold">رقم الكرت</th>
                            <th className="py-3 px-4 font-semibold">المبلغ</th>
                            <th className="py-3 px-4 font-semibold">المديونية بعدها</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                          {myPurchases.map((tx) => (
                            <tr key={tx.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                              <td className="py-3 px-4 font-mono" dir="ltr">{tx.id}</td>
                              <td className="py-3 px-4 tabular-nums text-slate-500 dark:text-slate-400">
                                {formatDateTime(tx.createdAt)}
                              </td>
                              <td className="py-3 px-4 font-semibold">فئة {tx.voucherCategory ?? tx.amount} ريال</td>
                              <td className="py-3 px-4 font-mono font-bold" dir="ltr">{tx.voucherUsername ?? '—'}</td>
                              <td className="py-3 px-4 font-mono tabular-nums font-bold text-red-600 dark:text-red-400">
                                {formatYER(tx.amount)}
                              </td>
                              <td className="py-3 px-4 font-mono tabular-nums">{formatYER(tx.debtAfter)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Payments Tab */}
          {activeTab === 'payments' && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">سجل عمليات السداد</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  إجمالي السدادات: {formatYER(myPayments.reduce((acc, p) => acc + p.amount, 0))}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] overflow-hidden">
                {myPayments.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    لا توجد دفعات سداد مسجلة حتى الآن.
                  </div>
                ) : (
                  <>
                    <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                      {myPayments.map((p) => (
                        <div key={p.id} className="p-4 flex items-center justify-between gap-3">
                          <div className="space-y-0.5">
                            <div className="text-xs font-bold text-slate-900 dark:text-white">
                              {getPaymentMethodLabel(p.paymentMethod)} · <span className="font-mono" dir="ltr">{p.receiptNumber ?? p.id}</span>
                            </div>
                            <div className="text-[11px] text-slate-400 tabular-nums">
                              {formatDateTime(p.createdAt)}
                            </div>
                          </div>
                          <div className="text-left font-mono tabular-nums shrink-0">
                            <div className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
                              {formatYER(p.amount)}
                            </div>
                            <div className="text-[10px] text-slate-500 mt-0.5">
                              المتبقي: {formatYER(p.debtAfter)}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-right text-xs">
                        <thead className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <tr>
                            <th className="py-3 px-4 font-semibold">التاريخ</th>
                            <th className="py-3 px-4 font-semibold">رقم الإيصال</th>
                            <th className="py-3 px-4 font-semibold">الطريقة</th>
                            <th className="py-3 px-4 font-semibold">المبلغ المسدد</th>
                            <th className="py-3 px-4 font-semibold">المديونية بعدها</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                          {myPayments.map((p) => (
                            <tr key={p.id}>
                              <td className="py-3 px-4 tabular-nums text-slate-500 dark:text-slate-400">
                                {formatDateTime(p.createdAt)}
                              </td>
                              <td className="py-3 px-4 font-mono" dir="ltr">{p.receiptNumber ?? p.id}</td>
                              <td className="py-3 px-4">{getPaymentMethodLabel(p.paymentMethod)}</td>
                              <td className="py-3 px-4 font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                                {formatYER(p.amount)}
                              </td>
                              <td className="py-3 px-4 font-mono tabular-nums">{formatYER(p.debtAfter)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Account Statement Tab */}
          {activeTab === 'statement' && (
            <StatementTable user={user} transactions={myTransactions ?? []} />
          )}

          {/* Profile Tab */}
          {activeTab === 'profile' && (
            <div className="max-w-2xl space-y-5">
              <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] p-5 space-y-4">
                <h2 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                  ملخص الحساب المالي
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
                  <div>
                    <div className="text-slate-500">اسم المستخدم</div>
                    <div className="font-mono font-bold mt-1" dir="ltr">{user.username}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">نوع الحساب</div>
                    <div className="font-bold mt-1">{getRoleLabel(user.role)}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">الحالة</div>
                    <div className="font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                      {getUserStatusLabel(user.status)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">سقف الائتمان</div>
                    <div className="font-mono tabular-nums font-bold mt-1">{formatYER(user.creditLimit)}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">المديونية</div>
                    <div className="font-mono tabular-nums font-bold text-red-600 dark:text-red-400 mt-1">
                      {formatYER(user.outstandingDebt)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">المتاح</div>
                    <div className="font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                      {formatYER(availableCredit)}
                    </div>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
                  تعديل سقف المديونية أو نوع الحساب يتم من لوحة إدارة الشبكة فقط.
                </p>
              </div>

              <form
                onSubmit={handleSaveProfile}
                className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] p-5 space-y-4"
              >
                <h3 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
                  تعديل البيانات الشخصية
                </h3>
                <div className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold mb-1.5">الاسم الكامل</label>
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      required
                      className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold mb-1.5">رقم الجوال</label>
                      <input
                        type="tel"
                        dir="ltr"
                        value={editPhone}
                        onChange={(e) => setEditPhone(e.target.value)}
                        required
                        className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1.5">اسم الحي</label>
                      <input
                        type="text"
                        value={editNeighborhood}
                        onChange={(e) => setEditNeighborhood(e.target.value)}
                        required
                        className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="min-h-[44px] px-6 text-xs font-bold rounded-xl bg-blue-700 hover:bg-blue-600 text-white disabled:opacity-60 cursor-pointer active:scale-[0.98]"
                >
                  {savingProfile ? 'جاري الحفظ...' : 'حفظ التغييرات'}
                </button>
              </form>
            </div>
          )}
        </main>
      </div>

      {/* Ergonomic Mobile Bottom Tab Bar */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/90 dark:bg-[#0B111E]/90 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800/80 pb-safe no-print">
        <div className="grid grid-cols-5 h-16 items-center px-1">
          {[
            { id: 'overview' as BuyerTab, label: 'الرئيسية', icon: <Home className="w-5 h-5" /> },
            { id: 'buy' as BuyerTab, label: 'شراء', icon: <ShoppingCart className="w-5 h-5" /> },
            { id: 'vouchers' as BuyerTab, label: 'الكروت', icon: <Ticket className="w-5 h-5" /> },
            { id: 'statement' as BuyerTab, label: 'الكشف', icon: <FileText className="w-5 h-5" /> },
            { id: 'profile' as BuyerTab, label: 'حسابي', icon: <UserRound className="w-5 h-5" /> },
          ].map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative flex flex-col items-center justify-center gap-1 h-full text-[11px] font-bold transition-colors cursor-pointer ${
                  active ? 'text-blue-700 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {active && <span className="absolute top-0 w-8 h-0.5 rounded-full bg-blue-700 dark:bg-blue-400" />}
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Purchase Confirmation Modal (Bottom Sheet on Mobile) */}
      {confirmCategory && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-xs sm:p-4">
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#0F1624] border-t sm:border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-5 pb-safe">
            <div className="sm:hidden w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto -mt-2" />
            <div>
              <h3 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                تأكيد شراء كرت إنترنت
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                سيظهر لك رقم الكرت مباشرة فور التأكيد
              </p>
            </div>

            <div className="rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 p-4 space-y-2.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">الفئة المختارة</span>
                <span className="font-bold text-slate-900 dark:text-white">فئة {confirmCategory} ريال</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">القيمة المخصومة</span>
                <span className="font-mono font-extrabold text-blue-700 dark:text-blue-400">
                  {formatYER(confirmCategory)}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
                <span className="text-slate-500">المديونية بعد الشراء</span>
                <span className="font-mono font-bold">
                  {formatYER(user.outstandingDebt + confirmCategory)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">المتاح بعد الشراء</span>
                <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                  {formatYER(Math.max(0, availableCredit - confirmCategory))}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={purchasing}
                onClick={() => setConfirmCategory(null)}
                className="min-h-[48px] text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={purchasing}
                onClick={handleConfirmPurchase}
                className="col-span-2 min-h-[48px] text-sm font-bold rounded-xl bg-blue-700 hover:bg-blue-600 text-white disabled:opacity-60 cursor-pointer active:scale-[0.98]"
              >
                {purchasing ? 'جاري إصدار الكرت...' : 'تأكيد وإصدار الكرت'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Issued Voucher Thermal Ticket Modal */}
      {ticketModal && (
        <VoucherTicketModal
          voucher={ticketModal.voucher}
          transaction={ticketModal.tx}
          networkName={networkName}
          onClose={() => setTicketModal(null)}
        />
      )}
    </div>
  );
}
