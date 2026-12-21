import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowUpLeft,
  Banknote,
  Clock,
  ShoppingCart,
  Sparkles,
  Store,
  Ticket,
  TrendingUp,
  UserRound,
  Wallet,
} from 'lucide-react';
import {
  useAdminTransactions,
  useAdminUsers,
  useAdminVouchers,
} from '../../hooks/useFirestoreData';
import { seedStarterCloudData } from '../../services/domainService';
import { useAppStore } from '../../store/useAppStore';
import { VOUCHER_CATEGORIES } from '../../types/models';
import {
  formatDateTime,
  formatNumber,
  formatYER,
  getCreditUsagePercent,
  getTransactionTypeLabel,
} from '../../utils/format';

export default function AdminOverview({ onNavigateSection }: { onNavigateSection: (tab: string) => void }) {
  const { currentUser, addToast } = useAppStore();
  const { users } = useAdminUsers();
  const { vouchers } = useAdminVouchers();
  const { transactions } = useAdminTransactions();
  const [seeding, setSeeding] = useState(false);

  const stats = useMemo(() => {
    const distributors = users.filter((u) => u.role === 'DISTRIBUTOR' && u.status !== 'PENDING' && u.status !== 'REJECTED');
    const customers = users.filter((u) => u.role === 'CUSTOMER' && u.status !== 'PENDING' && u.status !== 'REJECTED');
    const pendingRequests = users.filter((u) => u.status === 'PENDING');
    const availableVouchers = vouchers.filter((v) => v.status === 'AVAILABLE');
    const soldVouchers = vouchers.filter((v) => v.status === 'SOLD' || v.status === 'REDEEMED');
    const totalSales = transactions
      .filter((t) => t.type === 'SALE')
      .reduce((sum, t) => sum + t.amount, 0);
    const totalDebt = users.reduce((sum, u) => sum + u.outstandingDebt, 0);
    const totalCollections = transactions
      .filter((t) => t.type === 'PAYMENT')
      .reduce((sum, t) => sum + t.amount, 0);

    return {
      distributorsCount: distributors.length,
      customersCount: customers.length,
      pendingCount: pendingRequests.length,
      availableCount: availableVouchers.length,
      soldCount: soldVouchers.length,
      totalSales,
      totalDebt,
      totalCollections,
    };
  }, [users, vouchers, transactions]);

  const last7DaysData = useMemo(() => {
    const days: Array<{ key: string; label: string; sales: number; collections: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = new Intl.DateTimeFormat('ar-YE', { weekday: 'short', day: 'numeric' }).format(d);
      days.push({ key, label, sales: 0, collections: 0 });
    }
    const map = new Map(days.map((d) => [d.key, d]));
    for (const tx of transactions) {
      const key = tx.createdAt.slice(0, 10);
      const entry = map.get(key);
      if (!entry) continue;
      if (tx.type === 'SALE') entry.sales += tx.amount;
      if (tx.type === 'PAYMENT') entry.collections += tx.amount;
    }
    return days;
  }, [transactions]);

  const categorySalesData = useMemo(() => {
    const map: Record<number, { name: string; count: number; revenue: number }> = {};
    for (const c of VOUCHER_CATEGORIES) {
      map[c.category] = { name: `${c.category} ر.ي`, count: 0, revenue: 0 };
    }
    for (const tx of transactions) {
      if (tx.type === 'SALE' && tx.voucherCategory && map[tx.voucherCategory]) {
        map[tx.voucherCategory].count += 1;
        map[tx.voucherCategory].revenue += tx.amount;
      }
    }
    return Object.values(map);
  }, [transactions]);

  const rolePieData = useMemo(
    () => [
      { name: 'الموزعون', value: stats.distributorsCount, color: '#2563eb' },
      { name: 'العملاء', value: stats.customersCount, color: '#0d9488' },
      { name: 'قيد المراجعة', value: stats.pendingCount, color: '#f59e0b' },
    ],
    [stats],
  );

  const alerts = useMemo(() => {
    const list: Array<{ title: string; detail: string; severity: 'warn' | 'danger' | 'info'; target: string }> = [];
    if (stats.pendingCount > 0) {
      list.push({
        title: `${stats.pendingCount} طلبات تسجيل جديدة`,
        detail: 'تحتاج إلى مراجعة واعتماد أو رفض من الإدارة.',
        severity: 'info',
        target: 'registrations',
      });
    }
    for (const u of users) {
      if (u.status === 'ACTIVE' && u.creditLimit > 0) {
        const pct = getCreditUsagePercent(u.creditLimit, u.outstandingDebt);
        if (pct >= 80) {
          list.push({
            title: `${u.fullName} — استهلاك ${pct}%`,
            detail: `المديونية ${formatYER(u.outstandingDebt)} من سقف ${formatYER(u.creditLimit)}`,
            severity: pct >= 100 ? 'danger' : 'warn',
            target: u.role === 'DISTRIBUTOR' ? 'distributors' : 'customers',
          });
        }
      }
      if (u.status === 'SUSPENDED') {
        list.push({
          title: `حساب موقوف: ${u.fullName}`,
          detail: u.suspendedReason ?? 'موقوف مؤقتاً من الإدارة',
          severity: 'danger',
          target: u.role === 'DISTRIBUTOR' ? 'distributors' : 'customers',
        });
      }
    }
    for (const c of VOUCHER_CATEGORIES) {
      const avail = vouchers.filter((v) => v.category === c.category && v.status === 'AVAILABLE').length;
      if (avail <= 5) {
        list.push({
          title: avail === 0 ? `نفاد مخزون فئة ${c.category} ريال` : `انخفاض مخزون فئة ${c.category} ريال (${avail} متاح)`,
          detail: 'يرجى رفع دفعة كروت جديدة لضمان استمرار البيع.',
          severity: avail === 0 ? 'danger' : 'warn',
          target: 'import',
        });
      }
    }
    return list;
  }, [users, vouchers, stats.pendingCount]);

  const handleSeedStarter = async () => {
    if (!currentUser || seeding) return;
    setSeeding(true);
    try {
      const res = await seedStarterCloudData(currentUser);
      addToast({
        type: 'success',
        title: `تمت إضافة ${res.count} كروت مبدئية بنجاح`,
        message: 'تم تفعيل ربط الباقات وتحديث عداد المخزون السحابي.',
      });
    } finally {
      setSeeding(false);
    }
  };

  const kpis = [
    {
      label: 'إجمالي المبيعات',
      value: formatYER(stats.totalSales),
      icon: TrendingUp,
      iconBg: 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400',
      target: 'reports',
    },
    {
      label: 'المديونيات القائمة',
      value: formatYER(stats.totalDebt),
      icon: Wallet,
      iconBg: 'bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400',
      target: 'debts',
    },
    {
      label: 'إجمالي التحصيلات',
      value: formatYER(stats.totalCollections),
      icon: Banknote,
      iconBg: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400',
      target: 'payments',
    },
    {
      label: 'الكروت المتوفرة',
      value: formatNumber(stats.availableCount),
      icon: Ticket,
      iconBg: 'bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400',
      target: 'inventory',
    },
    {
      label: 'الكروت المباعة',
      value: formatNumber(stats.soldCount),
      icon: ShoppingCart,
      iconBg: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200',
      target: 'sales',
    },
    {
      label: 'الموزعون',
      value: formatNumber(stats.distributorsCount),
      icon: Store,
      iconBg: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400',
      target: 'distributors',
    },
    {
      label: 'العملاء',
      value: formatNumber(stats.customersCount),
      icon: UserRound,
      iconBg: 'bg-cyan-50 dark:bg-cyan-950/60 text-cyan-600 dark:text-cyan-400',
      target: 'customers',
    },
    {
      label: 'طلبات التسجيل',
      value: formatNumber(stats.pendingCount),
      icon: Clock,
      iconBg: 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400',
      target: 'registrations',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
            لوحة المعلومات العامة
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            متابعة لحظية للمبيعات، المديونيات، المخزون، وطلبات التفعيل عبر السحابة
          </p>
        </div>

        {vouchers.length === 0 && (
          <button
            type="button"
            disabled={seeding}
            onClick={() => void handleSeedStarter()}
            className="min-h-[42px] inline-flex items-center gap-2 px-4 text-xs font-bold rounded-xl bg-teal-600 hover:bg-teal-500 text-white disabled:opacity-60 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>{seeding ? 'جاري التهيئة...' : 'إضافة 10 كروت مبدئية للتجربة'}</span>
          </button>
        )}
      </div>

      {/* 8 KPI Cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        {kpis.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => onNavigateSection(item.target)}
              className="group text-right rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] p-3.5 sm:p-4 hover:border-blue-400 dark:hover:border-blue-600/80 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between gap-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${item.iconBg}`}>
                  <Icon className="w-4 h-4" />
                </div>
                <ArrowUpLeft className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-blue-500 transition-colors shrink-0" />
              </div>
              <div className="space-y-0.5 min-w-0">
                <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 truncate">
                  {item.label}
                </div>
                <div className="text-base sm:text-xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white truncate">
                  {item.value}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* 4 Analytics Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 sm:gap-5">
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
              مبيعات آخر 7 أيام
            </h2>
            <span className="text-[11px] text-slate-400">ريال يمني</span>
          </div>
          <div className="h-56 sm:h-60 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={last7DaysData}>
                <defs>
                  <linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.18} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={45} />
                <Tooltip
                  formatter={(v) => [formatYER(Number(v ?? 0)), 'المبيعات']}
                  contentStyle={{
                    borderRadius: 12,
                    fontSize: 12,
                    border: '1px solid #1e293b',
                    backgroundColor: '#0f172a',
                    color: '#f8fafc',
                  }}
                />
                <Area type="monotone" dataKey="sales" stroke="#2563eb" fill="url(#salesFill)" strokeWidth={2.5} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
              الإيراد حسب فئة الكرت
            </h2>
            <span className="text-[11px] text-slate-400">الفئات الخمس</span>
          </div>
          <div className="h-56 sm:h-60 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categorySalesData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.18} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={45} />
                <Tooltip
                  formatter={(v) => [formatYER(Number(v ?? 0)), 'إجمالي الإيراد']}
                  contentStyle={{
                    borderRadius: 12,
                    fontSize: 12,
                    border: '1px solid #1e293b',
                    backgroundColor: '#0f172a',
                    color: '#f8fafc',
                  }}
                />
                <Bar dataKey="revenue" fill="#0d9488" radius={[8, 8, 0, 0]} maxBarSize={42} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] p-4 sm:p-5 space-y-3">
          <h2 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
            توزيع الحسابات المسجلة
          </h2>
          <div className="flex flex-col sm:flex-row items-center gap-4">
            <div className="h-52 w-full sm:flex-1" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={rolePieData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={48}
                    outerRadius={80}
                    paddingAngle={4}
                  >
                    {rolePieData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      borderRadius: 12,
                      fontSize: 12,
                      border: '1px solid #1e293b',
                      backgroundColor: '#0f172a',
                      color: '#f8fafc',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="flex sm:flex-col flex-wrap justify-center gap-3 text-xs shrink-0">
              {rolePieData.map((item) => (
                <div key={item.name} className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-sm shrink-0" style={{ background: item.color }} />
                  <span className="text-slate-600 dark:text-slate-300">{item.name}:</span>
                  <strong className="font-mono tabular-nums text-slate-900 dark:text-white">{item.value}</strong>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
              التحصيلات مقابل المبيعات
            </h2>
            <span className="text-[11px] text-slate-400">آخر 7 أيام</span>
          </div>
          <div className="h-56 sm:h-60 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={last7DaysData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.18} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={45} />
                <Tooltip
                  formatter={(v, name) => [
                    formatYER(Number(v ?? 0)),
                    name === 'sales' ? 'المبيعات الآجلة' : 'التحصيلات',
                  ]}
                  contentStyle={{
                    borderRadius: 12,
                    fontSize: 12,
                    border: '1px solid #1e293b',
                    backgroundColor: '#0f172a',
                    color: '#f8fafc',
                  }}
                />
                <Bar dataKey="sales" fill="#2563eb" radius={[6, 6, 0, 0]} maxBarSize={24} />
                <Bar dataKey="collections" fill="#10b981" radius={[6, 6, 0, 0]} maxBarSize={24} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Split: Recent Transactions + Important Alerts */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 sm:gap-5">
        <div className="xl:col-span-2 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between">
            <h2 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
              آخر العمليات المالية
            </h2>
            <button
              type="button"
              onClick={() => onNavigateSection('sales')}
              className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              عرض جميع المبيعات
            </button>
          </div>

          {transactions.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              لا توجد عمليات مالية مسجلة حتى الآن.
            </div>
          ) : (
            <>
              <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
                {transactions.slice(0, 8).map((tx) => (
                  <div key={tx.id} className="p-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{tx.userName}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {getTransactionTypeLabel(tx.type)} · {formatDateTime(tx.createdAt)}
                      </div>
                    </div>
                    <div
                      className={`font-mono tabular-nums text-xs font-extrabold whitespace-nowrap ${
                        tx.type === 'PAYMENT'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {tx.type === 'PAYMENT' ? '+' : ''}
                      {formatYER(tx.amount)}
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-200/80 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="py-3 px-4 font-bold">المستخدم</th>
                      <th className="py-3 px-4 font-bold">العملية</th>
                      <th className="py-3 px-4 font-bold">القيمة</th>
                      <th className="py-3 px-4 font-bold">التاريخ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {transactions.slice(0, 8).map((tx) => (
                      <tr key={tx.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                        <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">{tx.userName}</td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                          {getTransactionTypeLabel(tx.type)}
                        </td>
                        <td
                          className={`py-3 px-4 font-mono tabular-nums font-bold ${
                            tx.type === 'PAYMENT'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {formatYER(tx.amount)}
                        </td>
                        <td className="py-3 px-4 tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {formatDateTime(tx.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] overflow-hidden flex flex-col">
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              <h2 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
                التنبيهات المهمة
              </h2>
            </div>
            {alerts.length > 0 && (
              <span className="font-mono text-xs font-bold text-amber-600 dark:text-amber-400">
                {alerts.length}
              </span>
            )}
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {alerts.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                لا توجد تنبيهات عاجلة حالياً.
              </div>
            ) : (
              alerts.map((a, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onNavigateSection(a.target)}
                  className="w-full text-right p-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer space-y-1"
                >
                  <div
                    className={`text-xs font-bold ${
                      a.severity === 'danger'
                        ? 'text-red-600 dark:text-red-400'
                        : a.severity === 'warn'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-blue-600 dark:text-blue-400'
                    }`}
                  >
                    {a.title}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{a.detail}</div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
