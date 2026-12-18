import type { PaymentMethod, TransactionType, UserRole, UserStatus, VoucherCategory, VoucherStatus } from '../types/models';

export function formatYER(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${safe.toLocaleString('en-US')} ريال`;
}

export function formatNumber(n: number): string {
  return (Number.isFinite(n) ? Math.round(n) : 0).toLocaleString('en-US');
}

export function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('ar-YE', {
      timeZone: 'Asia/Aden',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16).replace('T', ' ');
  }
}

export function formatDateOnly(iso: string): string {
  try {
    return new Intl.DateTimeFormat('ar-YE', {
      timeZone: 'Asia/Aden',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

export function getAvailableCredit(creditLimit: number, outstandingDebt: number): number {
  return Math.max(0, Math.round(creditLimit) - Math.round(outstandingDebt));
}

export function getCreditUsagePercent(creditLimit: number, outstandingDebt: number): number {
  if (creditLimit <= 0) return outstandingDebt > 0 ? 100 : 0;
  return Math.min(100, Math.round((outstandingDebt / creditLimit) * 1000) / 10);
}

export function getRoleLabel(role: UserRole): string {
  switch (role) {
    case 'ADMIN':
      return 'الإدارة';
    case 'DISTRIBUTOR':
      return 'موزع';
    case 'CUSTOMER':
      return 'عميل';
  }
}

export function getUserStatusLabel(status: UserStatus): string {
  switch (status) {
    case 'ACTIVE':
      return 'نشط';
    case 'PENDING':
      return 'قيد المراجعة';
    case 'REJECTED':
      return 'مرفوض';
    case 'SUSPENDED':
      return 'موقوف';
    case 'DELETED':
      return 'معطّل';
  }
}

export function getVoucherStatusLabel(status: VoucherStatus): string {
  switch (status) {
    case 'AVAILABLE':
      return 'متاح';
    case 'RESERVED':
      return 'محجوز';
    case 'SOLD':
      return 'مباع';
    case 'REDEEMED':
      return 'مستخدم';
    case 'EXPIRED':
      return 'منتهي';
    case 'VOID':
      return 'ملغي';
  }
}

export function getTransactionTypeLabel(type: TransactionType): string {
  switch (type) {
    case 'SALE':
      return 'شراء كرت';
    case 'PAYMENT':
      return 'دفعة سداد';
    case 'CREDIT_LIMIT_CHANGE':
      return 'تعديل سقف الائتمان';
    case 'ADJUSTMENT':
      return 'تسوية معتمدة';
    case 'REFUND':
      return 'استرداد';
    case 'VOID':
      return 'إلغاء معتمد';
  }
}

export function getPaymentMethodLabel(method?: PaymentMethod): string {
  switch (method) {
    case 'CASH':
      return 'نقداً';
    case 'TRANSFER':
      return 'تحويل بنكي / محفظة';
    case 'OTHER':
      return 'طريقة أخرى';
    default:
      return '—';
  }
}

export function buildWhatsAppVoucherUrl(params: {
  networkName: string;
  category: VoucherCategory;
  price: number;
  username: string;
  password: string;
  transactionId: string;
}): string {
  const lines = [
    `شبكة ${params.networkName}`,
    `كرت إنترنت — فئة ${params.category} ريال`,
    `اسم المستخدم: ${params.username}`,
    params.password ? `كلمة المرور: ${params.password}` : null,
    `السعر: ${formatYER(params.price)}`,
    `رقم العملية: ${params.transactionId}`,
    `ملاحظة: (بيانات تجريبية - وضع Demo)`,
  ].filter(Boolean);

  return `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportRowsToCSV(filename: string, rows: Record<string, string | number>[]) {
  if (rows.length === 0) return;
  const headers = Object.keys(rows[0]);
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => headers.map((h) => escapeCsvCell(row[h])).join(',')),
  ];
  const csv = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function exportRowsToExcel(
  filename: string,
  sheetName: string,
  rows: Record<string, string | number>[],
) {
  const XLSX = await import('xlsx');
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
  XLSX.writeFile(workbook, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  const ts = Date.now().toString(36).toUpperCase().slice(-5);
  return `${prefix}-${ts}${rand}`;
}
