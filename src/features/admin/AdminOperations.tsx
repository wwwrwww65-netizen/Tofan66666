import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Printer,
  RotateCcw,
  Search,
  Wallet,
} from 'lucide-react';
import { db, resetDemoDatabase } from '../../lib/db';
import { recordPayment, updateSystemSettings } from '../../services/domainService';
import { mockUserManager } from '../../services/mikrotik/adapters';
import { useAppStore } from '../../store/useAppStore';
import { StatementTable, VoucherTicketModal } from '../../components/shared/SharedUI';
import {
  VOUCHER_CATEGORIES,
  type PaymentMethod,
  type Transaction,
  type Voucher,
  type VoucherCategory,
} from '../../types/models';
import {
  exportRowsToCSV,
  exportRowsToExcel,
  formatDateTime,
  formatNumber,
  formatYER,
  generateId,
  getAvailableCredit,
  getCreditUsagePercent,
  getPaymentMethodLabel,
  getRoleLabel,
} from '../../utils/format';

/* ============================================================================
 * 1. SALES VIEW
 * ========================================================================== */
export function AdminSalesView() {
  const transactions = useLiveQuery(() =>
    db.transactions
      .where('type')
      .equals('SALE')
      .toArray()
      .then((rows) => rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt))),
  ) ?? [];
  const vouchers = useLiveQuery(() => db.vouchers.toArray()) ?? [];
  const settings = useLiveQuery(() => db.settings.get('default'));

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'ALL' | VoucherCategory>('ALL');
  const [page, setPage] = useState(1);
  const [selectedTicket, setSelectedTicket] = useState<{ voucher: Voucher; tx: Transaction } | null>(null);
  const pageSize = 15;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions
      .filter((t) => (catFilter === 'ALL' ? true : t.voucherCategory === catFilter))
      .filter((t) => {
        if (!q) return true;
        return (
          t.id.toLowerCase().includes(q) ||
          t.userName.toLowerCase().includes(q) ||
          (t.voucherUsername ?? '').toLowerCase().includes(q)
        );
      });
  }, [transactions, search, catFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const handleExport = () => {
    exportRowsToCSV(
      'tufan-sales.csv',
      filtered.map((t) => ({
        'رقم العملية': t.id,
        المشتري: t.userName,
        'نوع الحساب': getRoleLabel(t.userRole),
        الفئة: t.voucherCategory ?? t.amount,
        السعر: t.amount,
        'رقم الكرت': t.voucherUsername ?? '',
        'تاريخ البيع': formatDateTime(t.createdAt),
      })),
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
            عمليات البيع
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            إجمالي المبيعات المعروضة: {formatNumber(filtered.length)} عملية ·{' '}
            <strong className="font-mono text-slate-900 dark:text-white">
              {formatYER(filtered.reduce((s, t) => s + t.amount, 0))}
            </strong>
          </p>
        </div>
        <button
          type="button"
          onClick={handleExport}
          className="min-h-[42px] inline-flex items-center gap-1.5 px-4 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1624] hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
        >
          <Download className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <span>تصدير CSV</span>
        </button>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="بحث برقم العملية، المشتري، الكرت..."
            className="w-full min-h-[44px] pr-10 pl-3.5 text-xs sm:text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1624]"
          />
        </div>

        <select
          value={catFilter}
          onChange={(e) => {
            setCatFilter(e.target.value === 'ALL' ? 'ALL' : (Number(e.target.value) as VoucherCategory));
            setPage(1);
          }}
          className="min-h-[44px] px-3.5 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1624]"
        >
          <option value="ALL">جميع الفئات</option>
          {VOUCHER_CATEGORIES.map((c) => (
            <option key={c.category} value={c.category}>فئة {c.category} ريال</option>
          ))}
        </select>
      </div>

      {/* Mobile Cards (< md) */}
      <div className="md:hidden space-y-2.5">
        {paged.map((tx) => {
          const vch = vouchers.find((v) => v.id === tx.voucherId);
          return (
            <div
              key={tx.id}
              className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] p-4 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-extrabold text-slate-900 dark:text-white truncate">{tx.userName}</div>
                  <div className="text-[11px] text-slate-500">
                    {getRoleLabel(tx.userRole)} · {formatDateTime(tx.createdAt)}
                  </div>
                </div>
                <span className="font-mono text-sm font-extrabold text-blue-600 dark:text-blue-400 whitespace-nowrap">
                  {formatYER(tx.amount)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                <span className="font-mono text-xs font-bold tracking-wider text-slate-700 dark:text-slate-200" dir="ltr">
                  {tx.voucherUsername ?? '—'}
                </span>
                {vch && (
                  <button
                    type="button"
                    onClick={() => setSelectedTicket({ voucher: vch, tx })}
                    className="min-h-[36px] inline-flex items-center gap-1.5 px-3 text-xs font-bold rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-blue-600 hover:text-white cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>إيصال</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Desktop Table (>= md) */}
      <div className="hidden md:block rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] overflow-x-auto">
        <table className="w-full text-right text-xs">
          <thead className="bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-200/80 dark:border-slate-800 text-slate-500">
            <tr>
              <th className="py-3.5 px-4 font-bold">رقم العملية</th>
              <th className="py-3.5 px-4 font-bold">المشتري</th>
              <th className="py-3.5 px-4 font-bold">النوع</th>
              <th className="py-3.5 px-4 font-bold">الفئة / السعر</th>
              <th className="py-3.5 px-4 font-bold">رقم الكرت</th>
              <th className="py-3.5 px-4 font-bold">التاريخ</th>
              <th className="py-3.5 px-4 font-bold">الإيصال</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {paged.map((tx) => {
              const vch = vouchers.find((v) => v.id === tx.voucherId);
              return (
                <tr key={tx.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                  <td className="py-3.5 px-4 font-mono" dir="ltr">{tx.id}</td>
                  <td className="py-3.5 px-4 font-bold text-slate-900 dark:text-white">{tx.userName}</td>
                  <td className="py-3.5 px-4">{getRoleLabel(tx.userRole)}</td>
                  <td className="py-3.5 px-4 font-mono tabular-nums font-bold">{formatYER(tx.amount)}</td>
                  <td className="py-3.5 px-4 font-mono tracking-wider" dir="ltr">{tx.voucherUsername ?? '—'}</td>
                  <td className="py-3.5 px-4 tabular-nums text-slate-500 whitespace-nowrap">{formatDateTime(tx.createdAt)}</td>
                  <td className="py-3.5 px-4">
                    {vch && (
                      <button
                        type="button"
                        onClick={() => setSelectedTicket({ voucher: vch, tx })}
                        className="inline-flex items-center gap-1 px-3 py-1.5 font-bold rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-600 hover:text-white cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>إيصال</span>
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-xs text-slate-500">
        <span>إجمالي: <strong className="font-mono text-slate-900 dark:text-white">{formatNumber(filtered.length)}</strong></span>
        <div className="flex items-center gap-2">
          <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="min-h-[38px] px-3.5 font-bold rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1624] disabled:opacity-40 cursor-pointer">السابق</button>
          <span className="font-mono font-bold px-1">{page} / {totalPages}</span>
          <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="min-h-[38px] px-3.5 font-bold rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1624] disabled:opacity-40 cursor-pointer">التالي</button>
        </div>
      </div>

      {selectedTicket && (
        <VoucherTicketModal
          voucher={selectedTicket.voucher}
          transaction={selectedTicket.tx}
          networkName={settings?.networkName}
          onClose={() => setSelectedTicket(null)}
        />
      )}
    </div>
  );
}

/* ============================================================================
 * 2. PAYMENTS, DEBTS & STATEMENTS VIEW
 * ========================================================================== */
export function AdminPaymentsDebtView({ initialMode }: { initialMode: 'payments' | 'debts' | 'statements' }) {
  const { currentUser, addToast } = useAppStore();
  const users = useLiveQuery(() => db.users.toArray()) ?? [];
  const transactions = useLiveQuery(() => db.transactions.orderBy('createdAt').reverse().toArray()) ?? [];

  const nonAdminUsers = useMemo(
    () => users.filter((u) => u.role !== 'ADMIN' && u.status !== 'PENDING' && u.status !== 'REJECTED'),
    [users],
  );
  const debtors = useMemo(
    () => [...nonAdminUsers].filter((u) => u.outstandingDebt > 0).sort((a, b) => b.outstandingDebt - a.outstandingDebt),
    [nonAdminUsers],
  );
  const payments = useMemo(() => transactions.filter((t) => t.type === 'PAYMENT'), [transactions]);

  const [selectedUserId, setSelectedUserId] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [receipt, setReceipt] = useState(() => generateId('RCP'));
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [statementUserId, setStatementUserId] = useState('');

  const selectedDebtor = nonAdminUsers.find((u) => u.id === selectedUserId);
  const statementUser = nonAdminUsers.find((u) => u.id === statementUserId) ?? nonAdminUsers[0];
  const statementTxs = useMemo(
    () => (statementUser ? transactions.filter((t) => t.userId === statementUser.id) : []),
    [transactions, statementUser],
  );

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !selectedUserId || submitting) return;
    setSubmitting(true);
    try {
      await recordPayment(currentUser, {
        userId: selectedUserId,
        amount: Number(amount) || 0,
        method,
        receiptNumber: receipt,
        notes,
      });
      addToast({ type: 'success', title: 'تم اعتماد دفعة السداد وتحديث المديونية' });
      setAmount('');
      setReceipt(generateId('RCP'));
      setNotes('');
    } catch (err) {
      addToast({ type: 'error', title: err instanceof Error ? err.message : 'تعذر تسجيل الدفعة' });
    } finally {
      setSubmitting(false);
    }
  };

  if (initialMode === 'statements') {
    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
              كشوف الحسابات
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              اختر حساب موزع أو عميل لاستعراض وطباعة كشف الحساب الكامل
            </p>
          </div>
          <select
            value={statementUser?.id ?? ''}
            onChange={(e) => setStatementUserId(e.target.value)}
            className="w-full sm:w-auto min-h-[44px] px-3.5 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F1624] sm:min-w-[260px]"
          >
            {nonAdminUsers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.fullName} ({getRoleLabel(u.role)}) — مديونية {formatYER(u.outstandingDebt)}
              </option>
            ))}
          </select>
        </div>

        {statementUser && <StatementTable user={statementUser} transactions={statementTxs} />}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
          {initialMode === 'payments' ? 'التحصيلات وتسجيل السداد' : 'إدارة المديونيات'}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          إجمالي المديونيات القائمة:{' '}
          <strong className="font-mono text-red-600 dark:text-red-400">
            {formatYER(debtors.reduce((s, u) => s + u.outstandingDebt, 0))}
          </strong>{' '}
          · إجمالي التحصيلات:{' '}
          <strong className="font-mono text-emerald-600 dark:text-emerald-400">
            {formatYER(payments.reduce((s, p) => s + p.amount, 0))}
          </strong>
        </p>
      </div>

      {/* Record Payment Form */}
      <form
        onSubmit={handlePaySubmit}
        className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] p-4 sm:p-5 space-y-4"
      >
        <div className="flex items-center gap-2 font-display text-sm font-extrabold text-slate-900 dark:text-white">
          <Wallet className="w-4 h-4 text-emerald-600" />
          <span>تسجيل دفعة سداد جديدة</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 text-xs">
          <div>
            <label className="block font-bold mb-1.5">اختر الموزع أو العميل</label>
            <select
              value={selectedUserId}
              onChange={(e) => setSelectedUserId(e.target.value)}
              required
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="">— اختر حساباً عليه مديونية —</option>
              {debtors.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName} ({u.phone}) — {formatYER(u.outstandingDebt)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-bold mb-1.5">
              مبلغ السداد {selectedDebtor ? `(الأقصى ${formatYER(selectedDebtor.outstandingDebt)})` : ''}
            </label>
            <input
              type="number"
              min="1"
              max={selectedDebtor?.outstandingDebt ?? undefined}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
              placeholder="مثال: 5000"
              className="w-full min-h-[44px] px-3 font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block font-bold mb-1.5">طريقة السداد</label>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as PaymentMethod)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="CASH">نقداً</option>
              <option value="TRANSFER">تحويل</option>
              <option value="OTHER">أخرى</option>
            </select>
          </div>
          <div>
            <label className="block font-bold mb-1.5">رقم الإيصال</label>
            <input
              type="text"
              dir="ltr"
              value={receipt}
              onChange={(e) => setReceipt(e.target.value)}
              className="w-full min-h-[44px] px-3 font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block font-bold mb-1.5">ملاحظات</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="اختياري"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={submitting || !selectedUserId}
          className="w-full sm:w-auto min-h-[44px] px-6 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50 cursor-pointer"
        >
          {submitting ? 'جاري التسجيل...' : 'اعتماد دفعة السداد'}
        </button>
      </form>

      {/* Active Debts */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200/80 dark:border-slate-800/80 font-display text-sm font-extrabold">
          قائمة الحسابات المدينة ({debtors.length})
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
          {debtors.map((u) => {
            const pct = getCreditUsagePercent(u.creditLimit, u.outstandingDebt);
            return (
              <div key={u.id} className="p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">{u.fullName}</div>
                    <div className="text-[11px] text-slate-500">{getRoleLabel(u.role)}</div>
                  </div>
                  <div className="text-left">
                    <div className="font-mono text-sm font-extrabold text-red-600 dark:text-red-400">
                      {formatYER(u.outstandingDebt)}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">استهلاك {pct}%</div>
                  </div>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>السقف: <strong className="font-mono">{formatYER(u.creditLimit)}</strong></span>
                  <span className="text-emerald-600 dark:text-emerald-400">
                    المتاح: <strong className="font-mono">{formatYER(getAvailableCredit(u.creditLimit, u.outstandingDebt))}</strong>
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-200/80 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="py-3.5 px-4 font-bold">الحساب</th>
                <th className="py-3.5 px-4 font-bold">النوع</th>
                <th className="py-3.5 px-4 font-bold">سقف الائتمان</th>
                <th className="py-3.5 px-4 font-bold">المديونية الحالية</th>
                <th className="py-3.5 px-4 font-bold">المتاح</th>
                <th className="py-3.5 px-4 font-bold">نسبة الاستهلاك</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {debtors.map((u) => {
                const pct = getCreditUsagePercent(u.creditLimit, u.outstandingDebt);
                return (
                  <tr key={u.id}>
                    <td className="py-3.5 px-4 font-bold">{u.fullName}</td>
                    <td className="py-3.5 px-4">{getRoleLabel(u.role)}</td>
                    <td className="py-3.5 px-4 font-mono tabular-nums">{formatYER(u.creditLimit)}</td>
                    <td className="py-3.5 px-4 font-mono tabular-nums font-bold text-red-600 dark:text-red-400">
                      {formatYER(u.outstandingDebt)}
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatYER(getAvailableCredit(u.creditLimit, u.outstandingDebt))}
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums font-bold">
                      <span className={pct >= 80 ? 'text-amber-600' : 'text-slate-700 dark:text-slate-200'}>{pct}%</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Payments History */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200/80 dark:border-slate-800/80 font-display text-sm font-extrabold">
          سجل التحصيلات المسجلة ({payments.length})
        </div>

        <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
          {payments.map((p) => (
            <div key={p.id} className="p-4 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{p.userName}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {getPaymentMethodLabel(p.paymentMethod)} · {formatDateTime(p.createdAt)}
                </div>
              </div>
              <div className="text-left shrink-0">
                <div className="font-mono text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
                  +{formatYER(p.amount)}
                </div>
                <div className="text-[10px] font-mono text-slate-400">المتبقي: {formatYER(p.debtAfter)}</div>
              </div>
            </div>
          ))}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-200/80 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="py-3.5 px-4 font-bold">التاريخ</th>
                <th className="py-3.5 px-4 font-bold">الإيصال</th>
                <th className="py-3.5 px-4 font-bold">الحساب</th>
                <th className="py-3.5 px-4 font-bold">الطريقة</th>
                <th className="py-3.5 px-4 font-bold">المبلغ</th>
                <th className="py-3.5 px-4 font-bold">المديونية بعد السداد</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {payments.map((p) => (
                <tr key={p.id}>
                  <td className="py-3.5 px-4 tabular-nums text-slate-500">{formatDateTime(p.createdAt)}</td>
                  <td className="py-3.5 px-4 font-mono" dir="ltr">{p.receiptNumber ?? p.id}</td>
                  <td className="py-3.5 px-4 font-bold">{p.userName}</td>
                  <td className="py-3.5 px-4">{getPaymentMethodLabel(p.paymentMethod)}</td>
                  <td className="py-3.5 px-4 font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                    {formatYER(p.amount)}
                  </td>
                  <td className="py-3.5 px-4 font-mono tabular-nums">{formatYER(p.debtAfter)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. REPORTS VIEW
 * ========================================================================== */
export function AdminReportsView() {
  const users = useLiveQuery(() => db.users.toArray()) ?? [];
  const vouchers = useLiveQuery(() => db.vouchers.toArray()) ?? [];
  const transactions = useLiveQuery(() => db.transactions.toArray()) ?? [];
  const batches = useLiveQuery(() => db.voucherBatches.toArray()) ?? [];

  const [range, setRange] = useState<'today' | 'yesterday' | '7d' | '30d' | 'month' | 'all'>('30d');

  const filteredTxs = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const dayMs = 86400 * 1000;

    return transactions.filter((t) => {
      const ts = new Date(t.createdAt).getTime();
      if (range === 'today') return ts >= startOfToday;
      if (range === 'yesterday') return ts >= startOfToday - dayMs && ts < startOfToday;
      if (range === '7d') return ts >= startOfToday - 6 * dayMs;
      if (range === '30d') return ts >= startOfToday - 29 * dayMs;
      if (range === 'month') return ts >= new Date(now.getFullYear(), now.getMonth(), 1).getTime();
      return true;
    });
  }, [transactions, range]);

  const reportSummary = useMemo(() => {
    const sales = filteredTxs.filter((t) => t.type === 'SALE');
    const payments = filteredTxs.filter((t) => t.type === 'PAYMENT');
    const distSales = sales.filter((s) => s.userRole === 'DISTRIBUTOR').reduce((sum, s) => sum + s.amount, 0);
    const custSales = sales.filter((s) => s.userRole === 'CUSTOMER').reduce((sum, s) => sum + s.amount, 0);
    const totalSales = sales.reduce((sum, s) => sum + s.amount, 0);
    const totalPayments = payments.reduce((sum, p) => sum + p.amount, 0);
    const totalDebt = users.reduce((sum, u) => sum + u.outstandingDebt, 0);
    const dupRejected = batches.reduce((s, b) => s + b.duplicateRecords + b.invalidRecords, 0);

    const byCategory = VOUCHER_CATEGORIES.map((c) => {
      const catSales = sales.filter((s) => s.voucherCategory === c.category);
      const available = vouchers.filter((v) => v.category === c.category && v.status === 'AVAILABLE').length;
      return {
        category: c.category,
        soldCount: catSales.length,
        revenue: catSales.reduce((s, x) => s + x.amount, 0),
        availableStock: available,
      };
    });

    return {
      salesCount: sales.length,
      totalSales,
      distSales,
      custSales,
      totalPayments,
      totalDebt,
      dupRejected,
      byCategory,
    };
  }, [filteredTxs, users, vouchers, batches]);

  const buildExportRows = () =>
    reportSummary.byCategory.map((row) => ({
      الفئة: `${row.category} ريال`,
      'الكروت المباعة': row.soldCount,
      'إجمالي المبيعات (ريال)': row.revenue,
      'المخزون المتاح حالياً': row.availableStock,
    }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
            التقارير والإحصائيات المالية
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            تقارير دقيقة متوافقة مع جميع الحركات الفعلية
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportRowsToCSV('tufan-financial-report.csv', buildExportRows())}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1624] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() => exportRowsToExcel('tufan-financial-report.xlsx', 'تقرير الفئات', buildExportRows())}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 text-xs font-bold rounded-xl bg-slate-900 dark:bg-blue-600 text-white cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>طباعة PDF</span>
          </button>
        </div>
      </div>

      {/* Period Filter */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-x-auto no-scrollbar text-xs no-print">
        {(
          [
            { id: 'today', label: 'اليوم' },
            { id: 'yesterday', label: 'أمس' },
            { id: '7d', label: 'آخر 7 أيام' },
            { id: '30d', label: 'آخر 30 يوماً' },
            { id: 'month', label: 'هذا الشهر' },
            { id: 'all', label: 'الكل' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setRange(item.id)}
            className={`min-h-[36px] px-3 font-bold rounded-lg cursor-pointer whitespace-nowrap ${
              range === item.id
                ? 'bg-white dark:bg-[#0F1624] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="print-area space-y-5">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {[
            { label: 'إجمالي المبيعات', value: formatYER(reportSummary.totalSales), sub: `${reportSummary.salesCount} كرت` },
            { label: 'مبيعات الموزعين', value: formatYER(reportSummary.distSales), sub: 'حسابات التوزيع' },
            { label: 'مشتريات العملاء', value: formatYER(reportSummary.custSales), sub: 'العملاء الأفراد' },
            { label: 'إجمالي التحصيلات', value: formatYER(reportSummary.totalPayments), sub: `المديونيات: ${formatYER(reportSummary.totalDebt)}` },
          ].map((c) => (
            <div key={c.label} className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] p-4 space-y-1">
              <div className="text-[11px] sm:text-xs text-slate-500">{c.label}</div>
              <div className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">{c.value}</div>
              <div className="text-[11px] text-slate-400">{c.sub}</div>
            </div>
          ))}
        </div>

        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] overflow-x-auto">
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200/80 dark:border-slate-800/80 font-display text-sm font-extrabold">
            تقرير المبيعات والمخزون حسب الفئة
          </div>
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-200/80 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="py-3.5 px-4 font-bold">الفئة</th>
                <th className="py-3.5 px-4 font-bold">المباع</th>
                <th className="py-3.5 px-4 font-bold">الإيراد</th>
                <th className="py-3.5 px-4 font-bold">المخزون المتاح</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {reportSummary.byCategory.map((r) => (
                <tr key={r.category}>
                  <td className="py-3.5 px-4 font-bold">فئة {r.category} ريال</td>
                  <td className="py-3.5 px-4 font-mono tabular-nums">{formatNumber(r.soldCount)}</td>
                  <td className="py-3.5 px-4 font-mono tabular-nums font-bold">{formatYER(r.revenue)}</td>
                  <td className="py-3.5 px-4 font-mono tabular-nums text-emerald-600 dark:text-emerald-400 font-bold">
                    {formatNumber(r.availableStock)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="text-xs text-slate-500 dark:text-slate-400">
          إجمالي السجلات المكررة أو المرفوضة أثناء الاستيراد: <strong className="font-mono">{reportSummary.dupRejected}</strong>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 4. AUDIT LOG & NOTIFICATIONS VIEW
 * ========================================================================== */
export function AdminAuditView({ mode }: { mode: 'audit' | 'notifications' }) {
  const logs = useLiveQuery(() => db.auditLogs.orderBy('createdAt').reverse().toArray()) ?? [];
  const notifications = useLiveQuery(() => db.notifications.orderBy('createdAt').reverse().toArray()) ?? [];

  if (mode === 'notifications') {
    return (
      <div className="space-y-4">
        <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
          مركز التنبيهات
        </h1>
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] divide-y divide-slate-100 dark:divide-slate-800/80">
          {notifications.map((n) => (
            <div key={n.id} className="p-4 flex flex-wrap items-start justify-between gap-2 text-xs">
              <div className="space-y-1">
                <div className="font-bold text-slate-900 dark:text-white">{n.title}</div>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{n.message}</p>
              </div>
              <span className="text-[11px] text-slate-400 tabular-nums">{formatDateTime(n.createdAt)}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
          سجل العمليات الحساسة
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          سجل غير قابل للتعديل لجميع العمليات الإدارية والمالية
        </p>
      </div>

      {/* Mobile Audit Cards */}
      <div className="md:hidden space-y-2.5">
        {logs.map((l) => (
          <div key={l.id} className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] p-4 space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono font-bold text-blue-600 dark:text-blue-400">{l.action}</span>
              <span className="text-[10px] text-slate-400 tabular-nums">{formatDateTime(l.createdAt)}</span>
            </div>
            <div className="font-bold text-slate-900 dark:text-white">{l.actorName}</div>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{l.details}</p>
          </div>
        ))}
      </div>

      {/* Desktop Audit Table */}
      <div className="hidden md:block rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] overflow-x-auto">
        <table className="w-full text-right text-xs">
          <thead className="bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-200/80 dark:border-slate-800 text-slate-500">
            <tr>
              <th className="py-3.5 px-4 font-bold">التاريخ والوقت</th>
              <th className="py-3.5 px-4 font-bold">المنفذ</th>
              <th className="py-3.5 px-4 font-bold">العملية</th>
              <th className="py-3.5 px-4 font-bold">القيمة السابقة</th>
              <th className="py-3.5 px-4 font-bold">القيمة الجديدة</th>
              <th className="py-3.5 px-4 font-bold">التفاصيل</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="py-3.5 px-4 tabular-nums text-slate-500 whitespace-nowrap">{formatDateTime(l.createdAt)}</td>
                <td className="py-3.5 px-4 font-semibold">{l.actorName}</td>
                <td className="py-3.5 px-4 font-mono text-blue-600 dark:text-blue-400">{l.action}</td>
                <td className="py-3.5 px-4 text-slate-500">{l.previousValue ?? '—'}</td>
                <td className="py-3.5 px-4 font-semibold">{l.newValue ?? '—'}</td>
                <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">{l.details}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ============================================================================
 * 5. SETTINGS & RESET DEMO VIEW
 * ========================================================================== */
export function AdminSettingsView({ onReset }: { onReset: () => void }) {
  const { currentUser, addToast } = useAppStore();
  const settings = useLiveQuery(() => db.settings.get('default'));
  const [routerTestResult, setRouterTestResult] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [networkName, setNetworkName] = useState('');
  const [supportPhone, setSupportPhone] = useState('');
  const [distLimit, setDistLimit] = useState('20000');
  const [custLimit, setCustLimit] = useState('5000');
  const [enableDist, setEnableDist] = useState(true);
  const [enableCust, setEnableCust] = useState(true);
  const [enable80, setEnable80] = useState(true);
  const [enableStock, setEnableStock] = useState(true);
  const [loaded, setLoaded] = useState(false);

  if (settings && !loaded) {
    setNetworkName(settings.networkName);
    setSupportPhone(settings.supportPhone);
    setDistLimit(String(settings.defaultDistributorCreditLimit));
    setCustLimit(String(settings.defaultCustomerCreditLimit));
    setEnableDist(settings.enableDistributorSales);
    setEnableCust(settings.enableCustomerSales);
    setEnable80(settings.enable80Alert);
    setEnableStock(settings.enableStockAlerts);
    setLoaded(true);
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setSaving(true);
    try {
      await updateSystemSettings(currentUser, {
        networkName,
        supportPhone,
        defaultDistributorCreditLimit: Number(distLimit) || 20000,
        defaultCustomerCreditLimit: Number(custLimit) || 5000,
        enableDistributorSales: enableDist,
        enableCustomerSales: enableCust,
        enable80Alert: enable80,
        enableStockAlerts: enableStock,
      });
      addToast({ type: 'success', title: 'تم حفظ إعدادات الشبكة والنظام' });
    } finally {
      setSaving(false);
    }
  };

  const handleTestMikrotik = async () => {
    const info = await mockUserManager.getRouterInfo();
    setRouterTestResult(`${info.identity} — RouterOS ${info.version} (Uptime: ${info.uptime})`);
  };

  const handleResetDemo = async () => {
    await resetDemoDatabase();
    addToast({ type: 'success', title: 'تمت إعادة تهيئة بيانات التجربة بنجاح' });
    onReset();
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
          إعدادات الشبكة والنظام
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          إدارة سياسات البيع، التنبيهات، محاكي المايكروتك، وإعادة تهيئة البيانات
        </p>
      </div>

      <form onSubmit={handleSave} className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] p-4 sm:p-5 space-y-5 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-bold mb-1.5">اسم الشبكة</label>
            <input
              type="text"
              value={networkName}
              onChange={(e) => setNetworkName(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block font-bold mb-1.5">رقم التواصل والدعم الفني</label>
            <input
              type="text"
              dir="ltr"
              value={supportPhone}
              onChange={(e) => setSupportPhone(e.target.value)}
              className="w-full min-h-[44px] px-3.5 font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block font-bold mb-1.5">السقف الافتراضي للموزع (ريال)</label>
            <input
              type="number"
              value={distLimit}
              onChange={(e) => setDistLimit(e.target.value)}
              className="w-full min-h-[44px] px-3.5 font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block font-bold mb-1.5">السقف الافتراضي للعميل (ريال)</label>
            <input
              type="number"
              value={custLimit}
              onChange={(e) => setCustLimit(e.target.value)}
              className="w-full min-h-[44px] px-3.5 font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800/80">
          {[
            { label: 'تفعيل البيع للموزعين', checked: enableDist, set: setEnableDist },
            { label: 'تفعيل البيع للعملاء', checked: enableCust, set: setEnableCust },
            { label: 'تفعيل تنبيه استهلاك 80%', checked: enable80, set: setEnable80 },
            { label: 'تفعيل تنبيهات انخفاض المخزون', checked: enableStock, set: setEnableStock },
          ].map((t) => (
            <label key={t.label} className="min-h-[46px] flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 cursor-pointer">
              <span className="font-bold">{t.label}</span>
              <input
                type="checkbox"
                checked={t.checked}
                onChange={(e) => t.set(e.target.checked)}
                className="w-4 h-4 accent-blue-600"
              />
            </label>
          ))}
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full sm:w-auto min-h-[44px] px-6 text-xs font-bold rounded-xl bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
        >
          {saving ? 'جاري الحفظ...' : 'حفظ الإعدادات'}
        </button>
      </form>

      {/* MikroTik Adapter Diagnostic */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] p-4 sm:p-5 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
              طبقة الربط مع MikroTik (RB1100AHx4 · RouterOS v6)
            </h2>
            <p className="text-slate-500 dark:text-slate-400 mt-0.5">
              يعمل حالياً بوضع المحاكاة المحلية — جاهز للربط المباشر مع السيرفر
            </p>
          </div>
          <button
            type="button"
            onClick={handleTestMikrotik}
            className="min-h-[40px] px-4 font-bold rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            فحص المحاكي
          </button>
        </div>
        {routerTestResult && (
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 flex items-center gap-2 font-mono">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span dir="ltr">{routerTestResult}</span>
          </div>
        )}
      </div>

      {/* Reset Demo */}
      <div className="rounded-2xl border border-red-200 dark:border-red-900/80 bg-red-50/50 dark:bg-red-950/20 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-sm font-extrabold text-red-700 dark:text-red-300">
            إعادة تهيئة بيانات التجربة
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            يعيد جميع الكروت والحسابات والمديونيات والطلبات إلى الحالة الافتراضية.
          </p>
        </div>
        <button
          type="button"
          onClick={handleResetDemo}
          className="w-full sm:w-auto min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 text-xs font-bold rounded-xl bg-red-600 hover:bg-red-500 text-white cursor-pointer whitespace-nowrap"
        >
          <RotateCcw className="w-4 h-4" />
          <span>إعادة تهيئة الآن</span>
        </button>
      </div>
    </div>
  );
}
