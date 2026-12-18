import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Eye, EyeOff, Search } from 'lucide-react';
import { db } from '../../lib/db';
import { VOUCHER_CATEGORIES, type VoucherCategory, type VoucherStatus } from '../../types/models';
import { formatDateTime, formatNumber, formatYER, getVoucherStatusLabel } from '../../utils/format';

export default function AdminInventory() {
  const vouchers = useLiveQuery(() => db.vouchers.toArray()) ?? [];
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'ALL' | VoucherCategory>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | VoucherStatus>('ALL');
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const summary = useMemo(() => {
    return VOUCHER_CATEGORIES.map((c) => {
      const subset = vouchers.filter((v) => v.category === c.category);
      const available = subset.filter((v) => v.status === 'AVAILABLE').length;
      const sold = subset.filter((v) => v.status === 'SOLD' || v.status === 'REDEEMED').length;
      const reserved = subset.filter((v) => v.status === 'RESERVED').length;
      return { ...c, total: subset.length, available, sold, reserved };
    });
  }, [vouchers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vouchers
      .filter((v) => (catFilter === 'ALL' ? true : v.category === catFilter))
      .filter((v) => (statusFilter === 'ALL' ? true : v.status === statusFilter))
      .filter((v) => {
        if (!q) return true;
        return (
          v.username.toLowerCase().includes(q) ||
          v.batchId.toLowerCase().includes(q) ||
          v.profile.toLowerCase().includes(q) ||
          (v.soldToName ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [vouchers, search, catFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
          إدارة الكروت والمخزون
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          المخزون المركزي لجميع فئات الكروت الخمس وحالة كل كرت
        </p>
      </div>

      {/* 5 Category Cards — 2-col on mobile, 5-col on xl */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3">
        {summary.map((s) => (
          <button
            key={s.category}
            type="button"
            onClick={() => {
              setCatFilter(catFilter === s.category ? 'ALL' : s.category);
              setPage(1);
            }}
            className={`text-right rounded-2xl border p-3.5 sm:p-4 space-y-3 transition-all cursor-pointer ${
              catFilter === s.category
                ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-950/30 ring-1 ring-blue-500/40'
                : 'border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] hover:border-blue-400'
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
                {formatYER(s.price)}
              </span>
              <span className="font-mono text-[10px] text-slate-400">{s.profile}</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5 text-center pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-xs">
              <div>
                <div className="text-[10px] text-slate-500">الإجمالي</div>
                <div className="font-mono font-bold tabular-nums">{formatNumber(s.total)}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">متاح</div>
                <div
                  className={`font-mono font-extrabold tabular-nums ${
                    s.available <= 5 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {formatNumber(s.available)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">مباع</div>
                <div className="font-mono font-bold tabular-nums text-blue-600 dark:text-blue-400">
                  {formatNumber(s.sold)}
                </div>
              </div>
            </div>
          </button>
        ))}
      </div>

      {/* Filters */}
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
            placeholder="بحث برقم الكرت، الدفعة، المشتري..."
            className="w-full min-h-[44px] pr-10 pl-3.5 text-xs sm:text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1624]"
          />
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2 text-xs">
          <select
            value={catFilter}
            onChange={(e) => {
              const val = e.target.value;
              setCatFilter(val === 'ALL' ? 'ALL' : (Number(val) as VoucherCategory));
              setPage(1);
            }}
            className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1624]"
          >
            <option value="ALL">جميع الفئات</option>
            {VOUCHER_CATEGORIES.map((c) => (
              <option key={c.category} value={c.category}>
                فئة {c.category} ريال
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'ALL' | VoucherStatus);
              setPage(1);
            }}
            className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1624]"
          >
            <option value="ALL">جميع الحالات</option>
            <option value="AVAILABLE">متاح</option>
            <option value="SOLD">مباع</option>
            <option value="REDEEMED">مستخدم</option>
            <option value="RESERVED">محجوز</option>
            <option value="EXPIRED">منتهي</option>
            <option value="VOID">ملغي</option>
          </select>
        </div>
      </div>

      {/* Mobile Cards (< md) */}
      <div className="md:hidden space-y-2.5">
        {paged.map((v) => (
          <div
            key={v.id}
            className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] p-3.5 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-sm font-extrabold tracking-wider text-slate-900 dark:text-white" dir="ltr">
                {v.username}
              </span>
              <span
                className={`text-xs font-extrabold ${
                  v.status === 'AVAILABLE'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : v.status === 'SOLD' || v.status === 'REDEEMED'
                      ? 'text-blue-600 dark:text-blue-400'
                      : 'text-slate-500'
                }`}
              >
                {getVoucherStatusLabel(v.status)}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono font-bold text-slate-900 dark:text-slate-200">{formatYER(v.price)}</span>
              <span className="font-mono text-[11px]">{v.profile} · {v.batchId}</span>
            </div>
            {v.soldToName && (
              <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800/80 text-[11px] text-slate-500 dark:text-slate-400">
                المشتري: <strong className="text-slate-800 dark:text-slate-200">{v.soldToName}</strong>
                {v.soldAt ? ` · ${formatDateTime(v.soldAt)}` : ''}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Desktop Table (>= md) */}
      <div className="hidden md:block rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] overflow-x-auto">
        <table className="w-full text-right text-xs">
          <thead className="bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-200/80 dark:border-slate-800 text-slate-500 dark:text-slate-400">
            <tr>
              <th className="py-3.5 px-4 font-bold">رقم الكرت (اسم المستخدم)</th>
              <th className="py-3.5 px-4 font-bold">كلمة المرور</th>
              <th className="py-3.5 px-4 font-bold">الفئة</th>
              <th className="py-3.5 px-4 font-bold">الباقة</th>
              <th className="py-3.5 px-4 font-bold">الحالة</th>
              <th className="py-3.5 px-4 font-bold">الدفعة</th>
              <th className="py-3.5 px-4 font-bold">المشتري / تاريخ البيع</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {paged.map((v) => {
              const show = !!revealed[v.id];
              return (
                <tr key={v.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                  <td className="py-3.5 px-4 font-mono font-bold tracking-wider" dir="ltr">
                    {v.username}
                  </td>
                  <td className="py-3.5 px-4 font-mono" dir="ltr">
                    {v.password ? (
                      <div className="inline-flex items-center gap-2">
                        <span>{show ? v.password : '••••••'}</span>
                        <button
                          type="button"
                          onClick={() => setRevealed((r) => ({ ...r, [v.id]: !r[v.id] }))}
                          className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                        >
                          {show ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    ) : (
                      <span className="text-slate-400 font-sans text-[11px]">بدون</span>
                    )}
                  </td>
                  <td className="py-3.5 px-4 font-mono tabular-nums font-semibold">{formatYER(v.price)}</td>
                  <td className="py-3.5 px-4 font-mono text-slate-500">{v.profile}</td>
                  <td className="py-3.5 px-4 font-bold">
                    <span
                      className={
                        v.status === 'AVAILABLE'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : v.status === 'SOLD' || v.status === 'REDEEMED'
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-slate-500'
                      }
                    >
                      {getVoucherStatusLabel(v.status)}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 font-mono text-slate-500" dir="ltr">
                    {v.batchId}
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">
                    {v.soldToName ? `${v.soldToName} · ${v.soldAt ? formatDateTime(v.soldAt) : ''}` : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div className="flex items-center justify-between text-xs text-slate-500">
        <span>
          إجمالي النتائج: <strong className="font-mono tabular-nums text-slate-900 dark:text-white">{formatNumber(filtered.length)}</strong>
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="min-h-[38px] px-3.5 font-bold rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1624] disabled:opacity-40 cursor-pointer"
          >
            السابق
          </button>
          <span className="font-mono tabular-nums font-bold px-1">
            {page} / {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="min-h-[38px] px-3.5 font-bold rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1624] disabled:opacity-40 cursor-pointer"
          >
            التالي
          </button>
        </div>
      </div>
    </div>
  );
}
