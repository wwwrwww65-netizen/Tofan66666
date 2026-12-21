import { useMemo, useState } from 'react';
import { Check, Eye, X } from 'lucide-react';
import { useAdminUsers, useSystemSettings } from '../../hooks/useFirestoreData';
import { approveUserRegistration, rejectUserRegistration } from '../../services/domainService';
import { useAppStore } from '../../store/useAppStore';
import type { User } from '../../types/models';
import { formatDateTime, formatYER, getRoleLabel, getUserStatusLabel } from '../../utils/format';

export default function AdminRegistrations() {
  const { currentUser, addToast } = useAppStore();
  const { users } = useAdminUsers();
  const settings = useSystemSettings();

  const [roleFilter, setRoleFilter] = useState<'ALL' | 'DISTRIBUTOR' | 'CUSTOMER'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'ACTIVE' | 'REJECTED'>('PENDING');

  const [approveTarget, setApproveTarget] = useState<User | null>(null);
  const [creditInput, setCreditInput] = useState('20000');
  const [approveNotes, setApproveNotes] = useState('');

  const [rejectTarget, setRejectTarget] = useState<User | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const [detailTarget, setDetailTarget] = useState<User | null>(null);
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(() => {
    return users
      .filter((u) => u.role !== 'ADMIN')
      .filter((u) => (roleFilter === 'ALL' ? true : u.role === roleFilter))
      .filter((u) => (statusFilter === 'ALL' ? true : u.status === statusFilter));
  }, [users, roleFilter, statusFilter]);

  const openApprove = (u: User) => {
    setApproveTarget(u);
    const defaultLimit =
      u.role === 'DISTRIBUTOR'
        ? settings.defaultDistributorCreditLimit
        : settings.defaultCustomerCreditLimit;
    setCreditInput(String(defaultLimit));
    setApproveNotes('');
  };

  const handleApprove = async () => {
    if (!currentUser || !approveTarget || busy) return;
    setBusy(true);
    try {
      const res = await approveUserRegistration({
        admin: currentUser,
        targetUserId: approveTarget.id,
        creditLimit: Number(creditInput) || 0,
        notes: approveNotes,
      });
      if (!res.ok) {
        addToast({ type: 'error', title: res.error ?? 'تعذر اعتماد الحساب' });
        return;
      }
      addToast({
        type: 'success',
        title: `تم اعتماد حساب ${approveTarget.fullName}`,
        message: `السقف الائتماني المعتمد: ${formatYER(Number(creditInput) || 0)}`,
      });
      setApproveTarget(null);
    } catch (err) {
      addToast({ type: 'error', title: err instanceof Error ? err.message : 'تعذر اعتماد الحساب' });
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async () => {
    if (!currentUser || !rejectTarget || busy) return;
    setBusy(true);
    try {
      const res = await rejectUserRegistration({
        admin: currentUser,
        targetUserId: rejectTarget.id,
        reason: rejectReason,
      });
      if (!res.ok) {
        addToast({ type: 'error', title: res.error ?? 'تعذر رفض الطلب' });
        return;
      }
      addToast({ type: 'info', title: `تم رفض طلب ${rejectTarget.fullName}` });
      setRejectTarget(null);
      setRejectReason('');
    } catch (err) {
      addToast({ type: 'error', title: err instanceof Error ? err.message : 'تعذر رفض الطلب' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
          إدارة طلبات التسجيل
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          مراجعة طلبات الموزعين والعملاء الجدد وتحديد سقف الائتمان عند القبول
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-x-auto no-scrollbar text-xs">
          {(
            [
              { id: 'PENDING', label: 'قيد المراجعة' },
              { id: 'ACTIVE', label: 'مقبول' },
              { id: 'REJECTED', label: 'مرفوض' },
              { id: 'ALL', label: 'الكل' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`min-h-[36px] px-3 font-bold rounded-lg cursor-pointer whitespace-nowrap transition-colors ${
                statusFilter === f.id
                  ? 'bg-white dark:bg-[#0F1624] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-x-auto no-scrollbar text-xs">
          {(
            [
              { id: 'ALL', label: 'الجميع' },
              { id: 'DISTRIBUTOR', label: 'موزعون' },
              { id: 'CUSTOMER', label: 'عملاء' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setRoleFilter(f.id)}
              className={`min-h-[36px] px-3 font-bold rounded-lg cursor-pointer whitespace-nowrap transition-colors ${
                roleFilter === f.id
                  ? 'bg-white dark:bg-[#0F1624] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          لا توجد طلبات مطابقة للفلاتر المختارة.
        </div>
      ) : (
        <>
          <div className="md:hidden space-y-3">
            {filtered.map((u) => (
              <div
                key={u.id}
                className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                      {u.fullName}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {getRoleLabel(u.role)} · {u.neighborhood}
                    </div>
                  </div>
                  <span
                    className={`text-xs font-extrabold whitespace-nowrap ${
                      u.status === 'PENDING'
                        ? 'text-amber-600 dark:text-amber-400'
                        : u.status === 'ACTIVE'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {getUserStatusLabel(u.status)}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/60 dark:border-slate-800/70 p-2.5 text-xs">
                  <div>
                    <div className="text-[10px] text-slate-500">رقم الجوال</div>
                    <div className="font-mono font-bold mt-0.5" dir="ltr">
                      {u.phone}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">اسم المستخدم</div>
                    <div className="font-mono font-bold mt-0.5" dir="ltr">
                      {u.username}
                    </div>
                  </div>
                </div>

                <div className="text-[11px] text-slate-400 tabular-nums">
                  تاريخ التقديم: {formatDateTime(u.createdAt)}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  {u.status === 'PENDING' && (
                    <>
                      <button
                        type="button"
                        onClick={() => openApprove(u)}
                        className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                      >
                        <Check className="w-4 h-4" />
                        <span>قبول</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRejectTarget(u);
                          setRejectReason('');
                        }}
                        className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 text-xs font-bold rounded-xl bg-red-600 hover:bg-red-500 text-white cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                        <span>رفض</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setDetailTarget(u)}
                    className={`${
                      u.status === 'PENDING' ? 'w-11' : 'flex-1'
                    } min-h-[42px] inline-flex items-center justify-center gap-1.5 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer`}
                    title="التفاصيل"
                  >
                    <Eye className="w-4 h-4" />
                    {u.status !== 'PENDING' && <span>عرض التفاصيل</span>}
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden md:block rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-200/80 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-3.5 px-4 font-bold">الاسم</th>
                  <th className="py-3.5 px-4 font-bold">الجوال</th>
                  <th className="py-3.5 px-4 font-bold">الحي</th>
                  <th className="py-3.5 px-4 font-bold">البريد / المستخدم</th>
                  <th className="py-3.5 px-4 font-bold">النوع</th>
                  <th className="py-3.5 px-4 font-bold">التاريخ</th>
                  <th className="py-3.5 px-4 font-bold">الحالة</th>
                  <th className="py-3.5 px-4 font-bold">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filtered.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                    <td className="py-3.5 px-4 font-bold text-slate-900 dark:text-white">{u.fullName}</td>
                    <td className="py-3.5 px-4 font-mono tabular-nums" dir="ltr">
                      {u.phone}
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">{u.neighborhood}</td>
                    <td className="py-3.5 px-4 font-mono" dir="ltr">
                      <div>{u.username}</div>
                      <div className="text-[10px] text-slate-400">{u.email}</div>
                    </td>
                    <td className="py-3.5 px-4 font-semibold">{getRoleLabel(u.role)}</td>
                    <td className="py-3.5 px-4 tabular-nums text-slate-500 whitespace-nowrap">
                      {formatDateTime(u.createdAt)}
                    </td>
                    <td className="py-3.5 px-4 font-bold whitespace-nowrap">
                      <span
                        className={
                          u.status === 'PENDING'
                            ? 'text-amber-600 dark:text-amber-400'
                            : u.status === 'ACTIVE'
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
                          onClick={() => setDetailTarget(u)}
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          title="التفاصيل"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {u.status === 'PENDING' && (
                          <>
                            <button
                              type="button"
                              onClick={() => openApprove(u)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 font-bold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>قبول</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRejectTarget(u);
                                setRejectReason('');
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 font-bold rounded-lg bg-red-600 hover:bg-red-500 text-white cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>رفض</span>
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Approve Modal */}
      {approveTarget && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-xs sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#0F1624] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 pb-safe shadow-2xl space-y-4">
            <div className="sm:hidden w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto -mt-1" />
            <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
              اعتماد حساب — {approveTarget.fullName}
            </h3>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200/70 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              نوع الحساب: <strong className="text-slate-900 dark:text-white">{getRoleLabel(approveTarget.role)}</strong> ·
              المستخدم: <strong className="font-mono text-slate-900 dark:text-white">{approveTarget.username}</strong>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold mb-1.5">سقف المديونية المعتمد (ريال يمني)</label>
                <input
                  type="number"
                  min="0"
                  step="500"
                  value={creditInput}
                  onChange={(e) => setCreditInput(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1.5">ملاحظات المدير (اختياري)</label>
                <textarea
                  rows={2}
                  value={approveNotes}
                  onChange={(e) => setApproveNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setApproveTarget(null)}
                className="min-h-[46px] text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleApprove()}
                className="min-h-[46px] text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
              >
                {busy ? 'جاري الاعتماد...' : 'اعتماد الحساب'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-xs sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#0F1624] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 pb-safe shadow-2xl space-y-4">
            <div className="sm:hidden w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto -mt-1" />
            <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
              رفض طلب التسجيل — {rejectTarget.fullName}
            </h3>
            <div>
              <label className="block text-xs font-bold mb-1.5">سبب الرفض</label>
              <textarea
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="مثال: بيانات العنوان غير واضحة..."
                className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="min-h-[46px] text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleReject()}
                className="min-h-[46px] text-xs font-bold rounded-xl bg-red-600 hover:bg-red-500 text-white cursor-pointer"
              >
                تأكيد الرفض
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Details Modal */}
      {detailTarget && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-xs sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#0F1624] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 pb-safe shadow-2xl space-y-4 text-xs">
            <div className="sm:hidden w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto -mt-1" />
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                تفاصيل الطلب
              </h3>
              <button
                type="button"
                onClick={() => setDetailTarget(null)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              <div className="py-2 flex justify-between"><span className="text-slate-500">الاسم:</span><strong>{detailTarget.fullName}</strong></div>
              <div className="py-2 flex justify-between"><span className="text-slate-500">البريد:</span><span className="font-mono" dir="ltr">{detailTarget.email}</span></div>
              <div className="py-2 flex justify-between"><span className="text-slate-500">الجوال:</span><span className="font-mono" dir="ltr">{detailTarget.phone}</span></div>
              <div className="py-2 flex justify-between"><span className="text-slate-500">الحي:</span><span>{detailTarget.neighborhood}</span></div>
              <div className="py-2 flex justify-between"><span className="text-slate-500">اسم المستخدم:</span><span className="font-mono" dir="ltr">{detailTarget.username}</span></div>
              <div className="py-2 flex justify-between"><span className="text-slate-500">النوع:</span><span>{getRoleLabel(detailTarget.role)}</span></div>
              <div className="py-2 flex justify-between"><span className="text-slate-500">الحالة:</span><span>{getUserStatusLabel(detailTarget.status)}</span></div>
              <div className="py-2 flex justify-between"><span className="text-slate-500">التاريخ:</span><span>{formatDateTime(detailTarget.createdAt)}</span></div>
            </div>
            {detailTarget.rejectedReason && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300">
                سبب الرفض: {detailTarget.rejectedReason}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
