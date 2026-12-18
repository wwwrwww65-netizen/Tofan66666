import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Info,
  Monitor,
  Moon,
  Printer,
  RotateCcw,
  Share2,
  Sun,
  Wifi,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import { db, resetDemoDatabase } from '../../lib/db';
import { markAllNotificationsRead, markNotificationRead } from '../../services/domainService';
import { useAppStore, type ThemeMode } from '../../store/useAppStore';
import { useOnlineStatus, usePWAInstall } from '../../hooks/usePWAInstall';
import type { Transaction, User, Voucher } from '../../types/models';
import {
  buildWhatsAppVoucherUrl,
  exportRowsToCSV,
  formatDateTime,
  formatYER,
  getAvailableCredit,
  getCreditUsagePercent,
  getPaymentMethodLabel,
  getTransactionTypeLabel,
} from '../../utils/format';

export function ThemeToggle() {
  const { theme, setTheme } = useAppStore();
  const modes: Array<{ mode: ThemeMode; label: string; icon: React.ReactNode }> = [
    { mode: 'light', label: 'نهاري', icon: <Sun className="w-3.5 h-3.5" /> },
    { mode: 'dark', label: 'ليلي', icon: <Moon className="w-3.5 h-3.5" /> },
    { mode: 'system', label: 'تلقائي', icon: <Monitor className="w-3.5 h-3.5" /> },
  ];

  return (
    <div
      className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800"
      role="group"
      aria-label="اختيار الثيم"
    >
      {modes.map((item) => {
        const active = theme === item.mode;
        return (
          <button
            key={item.mode}
            type="button"
            onClick={() => setTheme(item.mode)}
            title={item.label}
            className={`inline-flex items-center justify-center gap-1 min-h-[32px] min-w-[32px] px-2 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              active
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {item.icon}
            <span className="hidden md:inline">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function ToastContainer() {
  const { toasts, removeToast } = useAppStore();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-20 lg:bottom-5 left-4 right-4 sm:right-auto sm:left-5 z-[100] flex flex-col gap-2 sm:max-w-sm no-print pointer-events-none">
      {toasts.map((t) => {
        const styles =
          t.type === 'success'
            ? 'bg-emerald-950/95 text-emerald-50 border-emerald-800'
            : t.type === 'error'
              ? 'bg-red-950/95 text-red-50 border-red-800'
              : t.type === 'warning'
                ? 'bg-amber-950/95 text-amber-50 border-amber-800'
                : 'bg-slate-900/95 text-slate-50 border-slate-700';

        const Icon =
          t.type === 'success'
            ? CheckCircle2
            : t.type === 'error'
              ? XCircle
              : t.type === 'warning'
                ? AlertTriangle
                : Info;

        return (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-3 p-3.5 rounded-2xl border shadow-xl backdrop-blur-md ${styles}`}
          >
            <Icon className="w-4 h-4 mt-0.5 shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="text-xs font-bold">{t.title}</div>
              {t.message && <div className="text-xs opacity-90 mt-0.5 leading-relaxed">{t.message}</div>}
            </div>
            <button
              type="button"
              onClick={() => removeToast(t.id)}
              className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
              aria-label="إغلاق"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function DemoBanner({ onResetComplete }: { onResetComplete?: () => void }) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const { logout, addToast } = useAppStore();

  const handleConfirmReset = async () => {
    setResetting(true);
    try {
      await resetDemoDatabase();
      logout();
      setConfirmOpen(false);
      addToast({
        type: 'success',
        title: 'تمت إعادة تهيئة بيانات التجربة',
        message: 'عادت جميع الكروت والحسابات والمديونيات إلى حالتها الابتدائية.',
      });
      onResetComplete?.();
    } catch {
      addToast({ type: 'error', title: 'تعذر إعادة تهيئة البيانات' });
    } finally {
      setResetting(false);
    }
  };

  return (
    <>
      <div className="bg-amber-50/90 dark:bg-amber-950/40 border-b border-amber-200/80 dark:border-amber-900/60 px-3 sm:px-4 py-1.5 text-[11px] sm:text-xs text-amber-950 dark:text-amber-200 no-print">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-medium min-w-0">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span className="truncate">
              <span className="hidden sm:inline">وضع تجريبي — البيانات محفوظة محلياً داخل المتصفح للتجربة والمعاينة.</span>
              <span className="sm:hidden">وضع عرض تجريبي محلي</span>
            </span>
          </div>
          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1 font-semibold rounded-lg bg-amber-200/70 hover:bg-amber-200 dark:bg-amber-900/60 dark:hover:bg-amber-900 text-amber-950 dark:text-amber-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>إعادة التجربة</span>
          </button>
        </div>
      </div>

      {confirmOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-xs sm:p-4">
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#0F1624] border-t sm:border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4 pb-safe">
            <div className="sm:hidden w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto -mt-2 mb-2" />
            <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
              تأكيد إعادة تهيئة بيانات التجربة
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              سيتم حذف جميع المبيعات والحسابات والتعديلات التجريبية الحالية وإعادة الكروت والمديونيات إلى حالتها الافتراضية (مع الحفاظ على الثيم).
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                disabled={resetting}
                className="min-h-[42px] px-4 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleConfirmReset}
                disabled={resetting}
                className="min-h-[42px] px-4 text-xs font-bold rounded-xl bg-red-600 hover:bg-red-700 text-white disabled:opacity-60 cursor-pointer"
              >
                {resetting ? 'جاري الإعادة...' : 'تأكيد إعادة البيانات'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function CreditProgress({
  creditLimit,
  outstandingDebt,
}: {
  creditLimit: number;
  outstandingDebt: number;
}) {
  const pct = getCreditUsagePercent(creditLimit, outstandingDebt);
  const available = getAvailableCredit(creditLimit, outstandingDebt);

  const barColor =
    pct >= 100
      ? 'bg-red-600'
      : pct >= 80
        ? 'bg-amber-500'
        : pct >= 60
          ? 'bg-yellow-500'
          : 'bg-emerald-600';

  const statusText =
    pct >= 100
      ? 'تم استهلاك السقف بالكامل (100%) — يرجى السداد لاستئناف الشراء.'
      : pct >= 80
        ? 'تنبيه: قارب رصيدك المتاح على الانتهاء. يرجى تسديد جزء من المديونية.'
        : pct >= 60
          ? 'تنبيه متوسط: تجاوز استهلاكك 60% من السقف المعتمد.'
          : 'الوضع الائتماني سليم ومتاح للشراء الفوري.';

  const textStyle =
    pct >= 100
      ? 'text-red-700 dark:text-red-300 bg-red-50/80 dark:bg-red-950/40 border-red-200/80 dark:border-red-900'
      : pct >= 80
        ? 'text-amber-800 dark:text-amber-200 bg-amber-50/80 dark:bg-amber-950/40 border-amber-200/80 dark:border-amber-900'
        : 'text-slate-600 dark:text-slate-300 bg-slate-50/80 dark:bg-slate-900/60 border-slate-200/70 dark:border-slate-800';

  return (
    <div className="rounded-2xl bg-white dark:bg-[#0F1624] border border-slate-200/80 dark:border-slate-800/80 p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-bold text-slate-900 dark:text-white">مؤشر استهلاك السقف الائتماني</span>
        <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 tabular-nums font-mono">
          <span>المتاح: {formatYER(available)}</span>
          <span aria-hidden="true">·</span>
          <span className="font-bold text-slate-900 dark:text-white">{pct}%</span>
        </div>
      </div>

      <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
        <div
          className={`h-full rounded-full transition-[width] duration-300 ${barColor}`}
          style={{ width: `${Math.min(100, pct)}%` }}
        />
      </div>

      <div className={`text-xs px-3.5 py-2.5 rounded-xl border font-medium leading-relaxed ${textStyle}`}>
        {statusText}
      </div>
    </div>
  );
}

export function NotificationBell({ user }: { user: User }) {
  const [open, setOpen] = useState(false);

  const notifications = useLiveQuery(async () => {
    const all = await db.notifications.orderBy('createdAt').reverse().toArray();
    return all.filter((n) =>
      user.role === 'ADMIN' ? n.targetRole === 'ADMIN' || !n.userId : n.userId === user.id,
    );
  }, [user.id, user.role]);

  const unreadCount = useMemo(
    () => (notifications ?? []).filter((n) => !n.isRead).length,
    [notifications],
  );

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative w-9 h-9 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer"
        aria-label="التنبيهات"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full bg-red-600 text-white text-[10px] font-bold font-mono tabular-nums">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute left-0 mt-2 w-[min(22rem,calc(100vw-2rem))] z-50 rounded-2xl bg-white dark:bg-[#0F1624] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                التنبيهات ({unreadCount} غير مقروء)
              </span>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => markAllNotificationsRead(user)}
                  className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  قراءة الكل
                </button>
              )}
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {!notifications || notifications.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  لا توجد تنبيهات حالياً.
                </div>
              ) : (
                notifications.slice(0, 20).map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => markNotificationRead(n.id)}
                    className={`w-full text-right p-3.5 transition-colors cursor-pointer ${
                      n.isRead
                        ? 'bg-white dark:bg-[#0F1624] hover:bg-slate-50 dark:hover:bg-slate-800/60'
                        : 'bg-blue-50/60 dark:bg-blue-950/30 hover:bg-blue-50 dark:hover:bg-blue-950/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">{n.title}</span>
                      <span className="text-[10px] text-slate-400 tabular-nums shrink-0">
                        {formatDateTime(n.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                      {n.message}
                    </p>
                  </button>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export function VoucherTicketModal({
  voucher,
  transaction,
  networkName = 'شبكة طوفان الأقصى',
  onClose,
}: {
  voucher: Voucher;
  transaction?: Transaction;
  networkName?: string;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const [paperSize, setPaperSize] = useState<'58mm' | '80mm' | 'A4'>('80mm');
  const [copied, setCopied] = useState(false);

  const txId = transaction?.id ?? voucher.saleTransactionId ?? voucher.id;
  const soldAt = transaction?.createdAt ?? voucher.soldAt ?? voucher.createdAt;

  const handleCopy = () => {
    const text = `شبكة ${networkName}\nفئة: ${voucher.category} ريال\nرقم الكرت (اسم المستخدم): ${voucher.username}`;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handlePrint = () => {
    window.print();
  };

  const handleGoToNetworkLogin = () => {
    navigator.clipboard?.writeText(voucher.username).catch(() => {});
    onClose();
    navigate('/');
  };

  const whatsappUrl = buildWhatsAppVoucherUrl({
    networkName,
    category: voucher.category,
    price: voucher.price,
    username: voucher.username,
    password: '',
    transactionId: txId,
  });

  const widthClass =
    paperSize === '58mm' ? 'max-w-[248px]' : paperSize === '80mm' ? 'max-w-[330px]' : 'max-w-lg';

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-xs sm:p-4 overflow-y-auto">
      <div className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#0F1624] border-t sm:border border-slate-200 dark:border-slate-800 shadow-2xl pb-safe">
        <div className="sm:hidden w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto mt-3 no-print" />
        <div className="px-5 py-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3 no-print">
          <div>
            <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
              تذكرة الكرت والطباعة
            </h3>
            <p className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
              تم إصدار الكرت بنجاح
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Paper size selector */}
          <div className="flex items-center justify-between gap-2 text-xs no-print">
            <span className="font-semibold text-slate-600 dark:text-slate-300">مقاس الطباعة:</span>
            <div className="inline-flex p-0.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              {(['58mm', '80mm', 'A4'] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setPaperSize(sz)}
                  className={`px-3 py-1.5 font-mono font-semibold rounded-lg cursor-pointer transition-colors ${
                    paperSize === sz
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          </div>

          {/* Printable Thermal Ticket */}
          <div
            className={`print-area mx-auto ${widthClass} w-full rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-950 p-5 text-center space-y-3.5`}
          >
            <div className="space-y-0.5 border-b border-dashed border-slate-300 dark:border-slate-700 pb-3">
              <div className="font-display text-base font-extrabold text-slate-900 dark:text-white">{networkName}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">كرت إنترنت لاسلكي</div>
            </div>

            <div className="py-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">فئة الكرت</div>
              <div className="font-display text-2xl font-extrabold text-blue-700 dark:text-blue-400 tabular-nums">
                {formatYER(voucher.price)}
              </div>
            </div>

            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-1.5 text-center">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                رقم الكرت (اسم المستخدم فقط — بدون كلمة مرور)
              </div>
              <div
                className="font-mono font-extrabold text-xl sm:text-2xl text-slate-900 dark:text-white tracking-widest select-all"
                dir="ltr"
              >
                {voucher.username}
              </div>
            </div>

            <div className="text-[11px] text-slate-500 dark:text-slate-400 space-y-1 border-t border-dashed border-slate-300 dark:border-slate-700 pt-3">
              <div>رقم العملية: <span className="font-mono" dir="ltr">{txId}</span></div>
              <div>التاريخ: {formatDateTime(soldAt)}</div>
              <div className="pt-1 text-slate-600 dark:text-slate-300">
                اتصل بشبكة الواي فاي وأدخل رقم الكرت في صفحة الدخول.
              </div>
            </div>
          </div>

          {/* Primary Actions */}
          <div className="grid grid-cols-3 gap-2 pt-1 no-print">
            <button
              type="button"
              onClick={handlePrint}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 text-xs font-bold rounded-xl bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors cursor-pointer active:scale-[0.98]"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" />
              <span>طباعة</span>
            </button>
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white transition-colors active:scale-[0.98]"
            >
              <Share2 className="w-3.5 h-3.5 shrink-0" />
              <span>واتساب</span>
            </a>
            <button
              type="button"
              onClick={handleCopy}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer active:scale-[0.98]"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" /> : <Copy className="w-3.5 h-3.5 shrink-0" />}
              <span>{copied ? 'نُسخ' : 'نسخ'}</span>
            </button>
          </div>

          {/* Return to Network Login Page Button */}
          <button
            type="button"
            onClick={handleGoToNetworkLogin}
            className="w-full min-h-[48px] no-print inline-flex items-center justify-center gap-2 px-4 text-xs sm:text-sm font-bold rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors cursor-pointer active:scale-[0.98]"
          >
            <Wifi className="w-4 h-4 shrink-0" />
            <span>العودة إلى صفحة الشبكة لتسجيل الدخول بالكرت</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function StatementTable({
  user,
  transactions,
  title = 'كشف الحساب التفصيلي',
}: {
  user: User;
  transactions: Transaction[];
  title?: string;
}) {
  const sorted = useMemo(
    () => [...transactions].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [transactions],
  );

  const handleExport = () => {
    const rows = sorted.map((t) => ({
      التاريخ: formatDateTime(t.createdAt),
      'رقم العملية': t.id,
      'نوع العملية': getTransactionTypeLabel(t.type),
      التفاصيل: t.description,
      'مدين (عليه)': t.type === 'SALE' || t.type === 'ADJUSTMENT' ? t.amount : 0,
      'دائن (له)': t.type === 'PAYMENT' || t.type === 'REFUND' ? t.amount : 0,
      'المديونية بعد العملية': t.debtAfter,
      'منفذ العملية': t.createdBy,
    }));
    exportRowsToCSV(`statement-${user.username}.csv`, rows);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div>
          <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">{title}</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {user.fullName} · السقف: {formatYER(user.creditLimit)} · المديونية: {formatYER(user.outstandingDebt)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 text-xs font-bold rounded-xl bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>طباعة الكشف</span>
          </button>
        </div>
      </div>

      <div className="print-area rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] overflow-hidden">
        <div className="hidden print:block p-4 border-b border-slate-300">
          <div className="text-lg font-bold">شبكة طوفان الأقصى — كشف حساب</div>
          <div className="text-xs mt-1">
            الحساب: {user.fullName} ({user.username}) | السقف: {formatYER(user.creditLimit)} | المديونية: {formatYER(user.outstandingDebt)}
          </div>
        </div>
        {sorted.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            لا توجد حركات مالية مسجلة لهذا الحساب بعد.
          </div>
        ) : (
          <>
            {/* Mobile Clean Ledger List */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800/80 print:hidden">
              {sorted.map((t) => {
                const debit = t.type === 'SALE' || t.type === 'ADJUSTMENT' ? t.amount : 0;
                const credit = t.type === 'PAYMENT' || t.type === 'REFUND' ? t.amount : 0;
                return (
                  <div key={t.id} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-white">
                          {getTransactionTypeLabel(t.type)}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                          {t.description}
                        </div>
                      </div>
                      <div className="text-left shrink-0 font-mono tabular-nums">
                        {debit > 0 && (
                          <div className="text-xs font-extrabold text-red-600 dark:text-red-400">
                            +{formatYER(debit)}
                          </div>
                        )}
                        {credit > 0 && (
                          <div className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
                            -{formatYER(credit)}
                          </div>
                        )}
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          الرصيد: {formatYER(t.debtAfter)}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span className="tabular-nums">{formatDateTime(t.createdAt)}</span>
                      <span className="font-mono" dir="ltr">{t.id}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop & Print Full Table */}
            <div className="hidden md:block print:block overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50/90 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-3 px-4 font-semibold whitespace-nowrap">التاريخ</th>
                    <th className="py-3 px-4 font-semibold whitespace-nowrap">رقم العملية</th>
                    <th className="py-3 px-4 font-semibold whitespace-nowrap">النوع</th>
                    <th className="py-3 px-4 font-semibold">التفاصيل</th>
                    <th className="py-3 px-4 font-semibold whitespace-nowrap">مدين</th>
                    <th className="py-3 px-4 font-semibold whitespace-nowrap">دائن</th>
                    <th className="py-3 px-4 font-semibold whitespace-nowrap">الرصيد بعد العملية</th>
                    <th className="py-3 px-4 font-semibold whitespace-nowrap">المنفذ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {sorted.map((t) => {
                    const debit = t.type === 'SALE' || t.type === 'ADJUSTMENT' ? t.amount : 0;
                    const credit = t.type === 'PAYMENT' || t.type === 'REFUND' ? t.amount : 0;
                    return (
                      <tr key={t.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 whitespace-nowrap text-slate-500 dark:text-slate-400 tabular-nums">
                          {formatDateTime(t.createdAt)}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap" dir="ltr">
                          {t.id}
                        </td>
                        <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                          {getTransactionTypeLabel(t.type)}
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-300 min-w-[200px]">
                          {t.description}
                          {t.paymentMethod && (
                            <span className="text-slate-400"> · {getPaymentMethodLabel(t.paymentMethod)}</span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-red-600 dark:text-red-400 whitespace-nowrap">
                          {debit > 0 ? formatYER(debit) : '—'}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                          {credit > 0 ? formatYER(credit) : '—'}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums font-bold text-slate-900 dark:text-white whitespace-nowrap">
                          {formatYER(t.debtAfter)}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {t.createdBy}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="min-h-[36px] inline-flex items-center gap-1.5 px-3 text-xs font-semibold rounded-xl bg-teal-600 hover:bg-teal-500 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">تثبيت التطبيق</span>
        <span className="sm:hidden">تثبيت</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="min-h-[36px] inline-flex items-center gap-1.5 px-3 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">تثبيت على iPhone</span>
          <span className="sm:hidden">تثبيت</span>
        </button>
        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 sm:p-4">
            <div className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#0F1624] border-t sm:border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-3 pb-safe">
              <div className="sm:hidden w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto -mt-2 mb-2" />
              <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                تثبيت التطبيق على iPhone
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                1. اضغط على زر <strong>مشاركة (Share)</strong> في متصفح Safari.<br />
                2. اختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full min-h-[44px] text-xs font-bold rounded-xl bg-blue-700 text-white cursor-pointer"
              >
                حسناً
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const online = useOnlineStatus();
  if (online) return null;

  return (
    <div className="fixed bottom-20 lg:bottom-4 right-4 z-50 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900 text-white border border-slate-700 shadow-lg text-xs font-semibold no-print">
      <WifiOff className="w-3.5 h-3.5 text-amber-400" />
      <span>وضع عدم الاتصال — يعمل النظام محلياً</span>
    </div>
  );
}
