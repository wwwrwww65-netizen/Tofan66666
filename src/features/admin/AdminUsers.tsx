import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Ban, CheckCircle, FileText, Search, SlidersHorizontal, Trash2, Wallet, X } from 'lucide-react';
import { db } from '../../lib/db';
import { deleteUserAccount, recordPayment, toggleUserSuspension, updateCreditLimit } from '../../services/domainService';
import { useAppStore } from '../../store/useAppStore';
import { StatementTable } from '../../components/shared/SharedUI';
import type { PaymentMethod, User } from '../../types/models';
import {
  formatDateOnly,
  formatNumber,
  formatYER,
  generateId,
  getAvailableCredit,
  getCreditUsagePercent,
  getUserStatusLabel,
} from '../../utils/format';

export default function AdminUsers({ role }: { role: 'DISTRIBUTOR' | 'CUSTOMER' }) {
  const { currentUser, addToast } = useAppStore();
  const users = useLiveQuery(() => db.users.where('role').equals(role).toArray(), [role]) ?? [];

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'ALL' | 'ACTIVE' | 'SUSPENDED' | 'NEAR_LIMIT' | 'HIGH_DEBT'>('ALL');

  const [creditTarget, setCreditTarget] = useState<User | null>(null);
  const [newLimit, setNewLimit] = useState('');
  const [limitReason, setLimitReason] = useState('');

  const [payTarget, setPayTarget] = useState<User | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('CASH');
  const [payReceipt, setPayReceipt] = useState('');
  const [payNotes, setPayNotes] = useState('');

  const [statementTarget, setStatementTarget] = useState<User | null>(null);
  const statementTxs =
    useLiveQuery(
      () => (statementTarget ? db.transactions.where('userId').equals(statementTarget.id).toArray() : []),
      [statementTarget?.id],
    ) ?? [];

  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [busy, setBusy] = useState(false);

  const activeUsers = useMemo(
    () => users.filter((u) => u.status !== 'PENDING' && u.status !== 'REJECTED'),
    [users],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeUsers
      .filter((u) => {
        if (!q) return true;
        return (
          u.fullName.toLowerCase().includes(q) ||
          u.phone.toLowerCase().includes(q) ||
          u.username.toLowerCase().includes(q) ||
          u.neighborhood.toLowerCase().includes(q)
        );
      })
      .filter((u) => {
        if (filter === 'ACTIVE') return u.status === 'ACTIVE';
        if (filter === 'SUSPENDED') return u.status === 'SUSPENDED';
        if (filter === 'NEAR_LIMIT') return getCreditUsagePercent(u.creditLimit, u.outstandingDebt) >= 80;
        if (filter === 'HIGH_DEBT') return u.outstandingDebt >= 5000;
        return true;
      });
  }, [activeUsers, search, filter]);

  const totalDebt = useMemo(
    () => activeUsers.reduce((sum, u) => sum + u.outstandingDebt, 0),
    [activeUsers],
  );

  const openPaymentModal = (u: User) => {
    setPayTarget(u);
    setPayAmount(String(u.outstandingDebt > 0 ? Math.min(2000, u.outstandingDebt) : ''));
    setPayMethod('CASH');
    setPayReceipt(generateId('RCP'));
    setPayNotes('');
  };

  const openCreditModal = (u: User) => {
    setCreditTarget(u);
    setNewLimit(String(u.creditLimit));
    setLimitReason('');
  };

  const handleSaveCreditLimit = async () => {
    if (!currentUser || !creditTarget || busy) return;
    setBusy(true);
    try {
      await updateCreditLimit(currentUser, creditTarget.id, Number(newLimit) || 0, limitReason);
      addToast({ type: 'success', title: `تم تحديث السقف الائتماني لـ ${creditTarget.fullName}` });
      setCreditTarget(null);
    } catch (err) {
      addToast({ type: 'error', title: err instanceof Error ? err.message : 'تعذر تعديل السقف' });
    } finally {
      setBusy(false);
    }
  };

  const handleRecordPayment = async () => {
    if (!currentUser || !payTarget || busy) return;
    setBusy(true);
    try {
      await recordPayment(currentUser, {
        userId: payTarget.id,
        amount: Number(payAmount) || 0,
        method: payMethod,
        receiptNumber: payReceipt,
        notes: payNotes,
      });
      addToast({
        type: 'success',
        title: `تم تسجيل دفعة سداد ${formatYER(Number(payAmount) || 0)}`,
        message: `تم تحديث مديونية ${payTarget.fullName} وكشف الحساب.`,
      });
      setPayTarget(null);
    } catch (err) {
      addToast({ type: 'error', title: err instanceof Error ? err.message : 'تعذر تسجيل الدفعة' });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleSuspend = async (u: User) => {
    if (!currentUser) return;
    const suspend = u.status !== 'SUSPENDED';
    try {
      await toggleUserSuspension(currentUser, u.id, suspend, suspend ? 'إيقاف من لوحة الإدارة' : undefined);
      addToast({
        type: suspend ? 'warning' : 'success',
        title: suspend ? `تم إيقاف حساب ${u.fullName}` : `تمت إعادة تفعيل حساب ${u.fullName}`,
      });
    } catch (err) {
      addToast({ type: 'error', title: err instanceof Error ? err.message : 'حدث خطأ' });
    }
  };

  const handleConfirmDelete = async () => {
    if (!currentUser || !deleteTarget || busy) return;
    setBusy(true);
    try {
      await deleteUserAccount(currentUser, deleteTarget.id, deleteReason);
      addToast({
        type: 'warning',
        title: `تم حذف حساب ${deleteTarget.fullName}`,
        message: 'تم تسجيل عملية الحذف في سجل التدقيق مع الاحتفاظ بالعمليات المالية السابقة.',
      });
      setDeleteTarget(null);
      setDeleteReason('');
    } catch (err) {
      addToast({ type: 'error', title: err instanceof Error ? err.message : 'تعذر حذف الحساب' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
            {role === 'DISTRIBUTOR' ? 'إدارة الموزعين' : 'إدارة العملاء'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {formatNumber(activeUsers.length)} حساب معتمد · إجمالي المديونية:{' '}
            <strong className="font-mono text-red-600 dark:text-red-400">{formatYER(totalDebt)}</strong>
          </p>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث بالاسم، الجوال، المستخدم، الحي..."
            className="w-full min-h-[44px] pr-10 pl-3.5 text-xs sm:text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1624]"
          />
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-x-auto no-scrollbar text-xs">
          {(
            [
              { id: 'ALL', label: 'الكل' },
              { id: 'ACTIVE', label: 'نشط' },
              { id: 'SUSPENDED', label: 'موقوف' },
              { id: 'NEAR_LIMIT', label: 'استهلاك ≥ 80%' },
              { id: 'HIGH_DEBT', label: 'مديونية مرتفعة' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`min-h-[36px] px-3 font-bold rounded-lg cursor-pointer whitespace-nowrap transition-colors ${
                filter === f.id
                  ? 'bg-white dark:bg-[#0F1624] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Empty State */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          لا توجد حسابات مطابقة.
        </div>
      ) : (
        <>
          {/* Mobile Touch Cards (< md) */}
          <div className="md:hidden space-y-3">
            {filtered.map((u) => {
              const avail = getAvailableCredit(u.creditLimit, u.outstandingDebt);
              const pct = getCreditUsagePercent(u.creditLimit, u.outstandingDebt);
              const barColor = pct >= 100 ? 'bg-red-500' : pct >= 80 ? 'bg-amber-500' : 'bg-emerald-500';
              return (
                <div
                  key={u.id}
                  className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] p-4 space-y-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                        {u.fullName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {u.neighborhood} · <span className="font-mono" dir="ltr">{u.phone}</span> ·{' '}
                        <span className="font-mono" dir="ltr">@{u.username}</span>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-extrabold whitespace-nowrap ${
                        u.status === 'ACTIVE'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {getUserStatusLabel(u.status)}
                    </span>
                  </div>

                  {/* 3 Financial Metrics */}
                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/60 dark:border-slate-800/70 p-2.5 text-center">
                    <div>
                      <div className="text-[10px] text-slate-500">السقف</div>
                      <div className="font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
                        {formatNumber(u.creditLimit)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">المديونية</div>
                      <div className="font-mono text-xs font-extrabold tabular-nums text-red-600 dark:text-red-400 mt-0.5">
                        {formatNumber(u.outstandingDebt)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">المتاح</div>
                      <div className="font-mono text-xs font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
                        {formatNumber(avail)}
                      </div>
                    </div>
                  </div>

                  {/* Utilization Bar */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-500">نسبة الاستهلاك</span>
                      <span
                        className={`font-mono font-bold ${
                          pct >= 100
                            ? 'text-red-600 dark:text-red-400'
                            : pct >= 80
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {pct}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div className={`h-full rounded-full ${barColor}`} style={{ width: `${Math.min(100, pct)}%` }} />
                    </div>
                  </div>

                  {/* Touch Action Buttons */}
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => openPaymentModal(u)}
                      disabled={u.outstandingDebt <= 0}
                      className="min-h-[42px] inline-flex items-center justify-center gap-1.5 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white cursor-pointer"
                    >
                      <Wallet className="w-4 h-4" />
                      <span>تسجيل سداد</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openCreditModal(u)}
                      className="min-h-[42px] inline-flex items-center justify-center gap-1.5 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <SlidersHorizontal className="w-4 h-4" />
                      <span>تعديل السقف</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setStatementTarget(u)}
                      className="min-h-[40px] inline-flex items-center justify-center gap-1 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>كشف</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleSuspend(u)}
                      className={`min-h-[40px] inline-flex items-center justify-center gap-1 text-xs font-semibold rounded-xl border cursor-pointer ${
                        u.status === 'SUSPENDED'
                          ? 'border-emerald-300 text-emerald-600 dark:border-emerald-800 dark:text-emerald-400'
                          : 'border-amber-200 text-amber-600 dark:border-amber-900 dark:text-amber-400'
                      }`}
                    >
                      {u.status === 'SUSPENDED' ? <CheckCircle className="w-3.5 h-3.5" /> : <Ban className="w-3.5 h-3.5" />}
                      <span>{u.status === 'SUSPENDED' ? 'تفعيل' : 'إيقاف'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteTarget(u);
                        setDeleteReason('');
                      }}
                      className="min-h-[40px] inline-flex items-center justify-center gap-1 text-xs font-semibold rounded-xl border border-red-200 text-red-600 dark:border-red-900 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table (>= md) */}
          <div className="hidden md:block rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-200/80 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-3.5 px-4 font-bold">الاسم / الحي</th>
                  <th className="py-3.5 px-4 font-bold">المستخدم / الجوال</th>
                  <th className="py-3.5 px-4 font-bold">سقف الائتمان</th>
                  <th className="py-3.5 px-4 font-bold">المديونية</th>
                  <th className="py-3.5 px-4 font-bold">المتاح</th>
                  <th className="py-3.5 px-4 font-bold">الاستهلاك</th>
                  <th className="py-3.5 px-4 font-bold">الحالة</th>
                  <th className="py-3.5 px-4 font-bold">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filtered.map((u) => {
                  const avail = getAvailableCredit(u.creditLimit, u.outstandingDebt);
                  const pct = getCreditUsagePercent(u.creditLimit, u.outstandingDebt);
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-slate-900 dark:text-white">{u.fullName}</div>
                        <div className="text-[11px] text-slate-500">
                          {u.neighborhood} · {formatDateOnly(u.createdAt)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono" dir="ltr">
                        <div className="text-slate-800 dark:text-slate-200">{u.username}</div>
                        <div className="text-[11px] text-slate-500">{u.phone}</div>
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums font-semibold whitespace-nowrap">
                        {formatYER(u.creditLimit)}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums font-bold text-red-600 dark:text-red-400 whitespace-nowrap">
                        {formatYER(u.outstandingDebt)}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                        {formatYER(avail)}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums whitespace-nowrap">
                        <span
                          className={`font-bold ${
                            pct >= 100
                              ? 'text-red-600 dark:text-red-400'
                              : pct >= 80
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {pct}%
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-bold whitespace-nowrap">
                        <span
                          className={
                            u.status === 'ACTIVE'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }
                        >
                          {getUserStatusLabel(u.status)}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openPaymentModal(u)}
                            disabled={u.outstandingDebt <= 0}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 font-bold rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white cursor-pointer"
                            title="تسجيل دفعة سداد"
                          >
                            <Wallet className="w-3.5 h-3.5" />
                            <span>سداد</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openCreditModal(u)}
                            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            title="تعديل سقف الائتمان"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setStatementTarget(u)}
                            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            title="كشف الحساب"
                          >
                            <FileText className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleSuspend(u)}
                            className={`p-2 rounded-lg border cursor-pointer ${
                              u.status === 'SUSPENDED'
                                ? 'border-emerald-300 text-emerald-600 hover:bg-emerald-50 dark:border-emerald-800'
                                : 'border-amber-200 text-amber-600 hover:bg-amber-50 dark:border-amber-900'
                            }`}
                            title={u.status === 'SUSPENDED' ? 'إعادة تفعيل الحساب' : 'إيقاف الحساب'}
                          >
                            {u.status === 'SUSPENDED' ? <CheckCircle className="w-3.5 h-3.5" /> : <Ban className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteTarget(u);
                              setDeleteReason('');
                            }}
                            className="p-2 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900 dark:hover:bg-red-950/50 cursor-pointer"
                            title="حذف الحساب"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Edit Credit Limit Bottom Sheet / Modal */}
      {creditTarget && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-xs sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#0F1624] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 pb-safe shadow-2xl space-y-4">
            <div className="sm:hidden w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto -mt-1" />
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-extrabold">تعديل سقف الائتمان</h3>
              <button
                type="button"
                onClick={() => setCreditTarget(null)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200/70 dark:border-slate-800 text-xs space-y-1">
              <div className="font-bold text-slate-900 dark:text-white">{creditTarget.fullName}</div>
              <div className="text-slate-500">
                السقف الحالي: <strong className="font-mono text-slate-900 dark:text-white">{formatYER(creditTarget.creditLimit)}</strong> ·
                المديونية: <strong className="font-mono text-red-600">{formatYER(creditTarget.outstandingDebt)}</strong>
              </div>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold mb-1.5">السقف الجديد (ريال)</label>
                <input
                  type="number"
                  min="0"
                  step="500"
                  value={newLimit}
                  onChange={(e) => setNewLimit(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1.5">سبب التعديل (مطلوب)</label>
                <input
                  type="text"
                  value={limitReason}
                  onChange={(e) => setLimitReason(e.target.value)}
                  placeholder="مثال: زيادة السقف بناءً على انتظام السداد"
                  className="w-full min-h-[46px] px-3.5 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setCreditTarget(null)}
                className="min-h-[46px] text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleSaveCreditLimit}
                className="min-h-[46px] text-xs font-bold rounded-xl bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
              >
                حفظ السقف الجديد
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Record Payment Bottom Sheet / Modal */}
      {payTarget && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-xs sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#0F1624] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 pb-safe shadow-2xl space-y-4">
            <div className="sm:hidden w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto -mt-1" />
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-extrabold">تسجيل دفعة سداد</h3>
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200/70 dark:border-slate-800 text-xs flex items-center justify-between">
              <span className="font-bold text-slate-900 dark:text-white">{payTarget.fullName}</span>
              <span className="text-slate-500">
                المديونية: <strong className="font-mono text-red-600">{formatYER(payTarget.outstandingDebt)}</strong>
              </span>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold mb-1.5">مبلغ السداد (ريال يمني)</label>
                <input
                  type="number"
                  min="1"
                  max={payTarget.outstandingDebt}
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1.5">طريقة السداد</label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                    className="w-full min-h-[46px] px-3 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="CASH">نقداً</option>
                    <option value="TRANSFER">تحويل</option>
                    <option value="OTHER">أخرى</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1.5">رقم الإيصال</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={payReceipt}
                    onChange={(e) => setPayReceipt(e.target.value)}
                    className="w-full min-h-[46px] px-3 text-xs font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1.5">ملاحظات</label>
                <input
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="اختياري"
                  className="w-full min-h-[46px] px-3.5 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="min-h-[46px] text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleRecordPayment}
                className="min-h-[46px] text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
              >
                اعتماد السداد
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full Statement Modal */}
      {statementTarget && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-xs sm:p-4 overflow-y-auto">
          <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#0F1624] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 pb-safe shadow-2xl space-y-4">
            <div className="sm:hidden w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto -mt-1 no-print" />
            <div className="flex items-center justify-between no-print">
              <h3 className="font-display text-base font-extrabold">كشف حساب — {statementTarget.fullName}</h3>
              <button
                type="button"
                onClick={() => setStatementTarget(null)}
                className="w-9 h-9 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <StatementTable user={statementTarget} transactions={statementTxs} />
          </div>
        </div>
      )}

      {/* Delete User Confirmation Bottom Sheet / Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-xs sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#0F1624] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 pb-safe shadow-2xl space-y-4">
            <div className="sm:hidden w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto -mt-1" />
            <div className="flex items-center gap-2 text-red-600 dark:text-red-400">
              <Trash2 className="w-5 h-5" />
              <h3 className="font-display text-base font-extrabold">تأكيد حذف الحساب</h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              هل أنت متأكد من حذف حساب <strong>{deleteTarget.fullName}</strong> (
              <span className="font-mono">{deleteTarget.username}</span>)؟ لن يتمكن من تسجيل الدخول بعد الحذف، مع الاحتفاظ بالعمليات المالية السابقة في السجل.
            </p>
            {deleteTarget.outstandingDebt > 0 && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 font-bold">
                تنبيه: لا يزال على هذا الحساب مديونية قائمة قدرها{' '}
                <span className="font-mono">{formatYER(deleteTarget.outstandingDebt)}</span>.
              </div>
            )}
            <div>
              <label className="block text-xs font-bold mb-1.5">سبب الحذف (اختياري)</label>
              <input
                type="text"
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder="مثال: إغلاق نقطة البيع أو تصفية الحساب"
                className="w-full min-h-[46px] px-3.5 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-[46px] text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmDelete}
                className="min-h-[46px] text-xs font-bold rounded-xl bg-red-600 hover:bg-red-500 text-white disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'جاري الحذف...' : 'تأكيد الحذف'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
