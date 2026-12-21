export type UserRole = 'ADMIN' | 'DISTRIBUTOR' | 'CUSTOMER';

export type UserStatus = 'PENDING' | 'ACTIVE' | 'REJECTED' | 'SUSPENDED';

export type VoucherCategory = 100 | 200 | 300 | 500 | 1000;

export type VoucherStatus = 'AVAILABLE' | 'RESERVED' | 'SOLD' | 'REDEEMED' | 'EXPIRED' | 'VOID';

export type TransactionType =
  | 'SALE'
  | 'PAYMENT'
  | 'CREDIT_LIMIT_CHANGE'
  | 'ADJUSTMENT'
  | 'REFUND'
  | 'VOID';

export type PaymentMethod = 'CASH' | 'TRANSFER' | 'OTHER';

export interface User {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  neighborhood: string;
  username: string;
  role: UserRole;
  status: UserStatus;
  creditLimit: number; // integer YER
  outstandingDebt: number; // integer YER
  createdAt: string;
  updatedAt: string;
  approvedAt?: string;
  approvedBy?: string;
  rejectedReason?: string;
  suspendedReason?: string;
  notes?: string;
  lastAlertThreshold?: number; // 0 | 80 | 100
  lastSaleTxId?: string;
}

export interface Voucher {
  id: string;
  username: string;
  password: string;
  category: VoucherCategory;
  price: number; // integer YER
  profile: string;
  batchId: string;
  status: VoucherStatus;
  soldToUserId?: string;
  soldToName?: string;
  soldAt?: string;
  saleTransactionId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StockSummary {
  id: string; // 'counts'
  c100: number;
  c200: number;
  c300: number;
  c500: number;
  c1000: number;
  updatedAt: string;
}

export interface Transaction {
  id: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  type: TransactionType;
  amount: number; // integer YER
  referenceId?: string;
  voucherId?: string;
  voucherUsername?: string;
  voucherCategory?: VoucherCategory;
  paymentMethod?: PaymentMethod;
  receiptNumber?: string;
  description: string;
  debtBefore: number;
  debtAfter: number;
  creditLimitBefore?: number;
  creditLimitAfter?: number;
  createdBy: string;
  createdAt: string;
  idempotencyKey?: string;
}

export interface VoucherBatch {
  id: string;
  fileName: string;
  totalRecords: number;
  importedRecords: number;
  duplicateRecords: number;
  invalidRecords: number;
  unclassifiedRecords: number;
  importedAt: string;
  importedBy: string;
}

export interface AppNotification {
  id: string;
  userId: string; // UID or 'ADMIN'
  targetRole: UserRole;
  type:
    | 'CREDIT_80'
    | 'CREDIT_100'
    | 'NEW_REGISTRATION'
    | 'ACCOUNT_APPROVED'
    | 'ACCOUNT_REJECTED'
    | 'ACCOUNT_SUSPENDED'
    | 'LOW_STOCK'
    | 'OUT_OF_STOCK'
    | 'SALE_SUCCESS'
    | 'PAYMENT_RECORDED'
    | 'SYSTEM';
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  targetType: 'USER' | 'VOUCHER' | 'BATCH' | 'TRANSACTION' | 'SETTINGS';
  targetId: string;
  previousValue?: string;
  newValue?: string;
  details: string;
  createdAt: string;
}

export interface ProfileMapping {
  id: string;
  profileName: string;
  category: VoucherCategory;
}

export interface SystemSettings {
  id: string;
  networkName: string;
  supportPhone: string;
  currency: string;
  timezone: string;
  enableDistributorSales: boolean;
  enableCustomerSales: boolean;
  defaultDistributorCreditLimit: number;
  defaultCustomerCreditLimit: number;
  creditWarningThresholdPercent: number;
  lowStockThreshold: number;
  showVoucherPasswordByDefault: boolean;
  enable80Alert: boolean;
  enableStockAlerts: boolean;
  enableRegistrationAlerts: boolean;
  version: string;
}

export const DEFAULT_SYSTEM_SETTINGS: SystemSettings = {
  id: 'default',
  networkName: 'شبكة طوفان الأقصى',
  supportPhone: '770000000',
  currency: 'ريال',
  timezone: 'Asia/Aden',
  enableDistributorSales: true,
  enableCustomerSales: true,
  defaultDistributorCreditLimit: 30000,
  defaultCustomerCreditLimit: 5000,
  creditWarningThresholdPercent: 80,
  lowStockThreshold: 5,
  showVoucherPasswordByDefault: false,
  enable80Alert: true,
  enableStockAlerts: true,
  enableRegistrationAlerts: true,
  version: '2.0.0-cloud',
};

export const EMPTY_STOCK_SUMMARY: StockSummary = {
  id: 'counts',
  c100: 0,
  c200: 0,
  c300: 0,
  c500: 0,
  c1000: 0,
  updatedAt: new Date(0).toISOString(),
};

export const VOUCHER_CATEGORIES: Array<{
  category: VoucherCategory;
  price: number;
  label: string;
  profile: string;
  duration: string;
  quota: string;
}> = [
  { category: 100, price: 100, label: 'فئة 100 ريال', profile: 'CARD100', duration: '3 ساعات', quota: '250 ميجا' },
  { category: 200, price: 200, label: 'فئة 200 ريال', profile: 'CARD200', duration: '7 ساعات', quota: '550 ميجا' },
  { category: 300, price: 300, label: 'فئة 300 ريال', profile: 'CARD300', duration: '12 ساعة', quota: '900 ميجا' },
  { category: 500, price: 500, label: 'فئة 500 ريال', profile: 'CARD500', duration: '25 ساعة', quota: '1.6 جيجا' },
  { category: 1000, price: 1000, label: 'فئة 1000 ريال', profile: 'CARD1000', duration: '60 ساعة', quota: '3.5 جيجا' },
];
