import Dexie, { type Table } from 'dexie';
import type {
  AppNotification,
  AuditLog,
  ProfileMapping,
  SystemSettings,
  Transaction,
  User,
  Voucher,
  VoucherBatch,
  VoucherCategory,
} from '../types/models';
import { VOUCHER_CATEGORIES } from '../types/models';

export class TufanAlAqsaDB extends Dexie {
  users!: Table<User, string>;
  vouchers!: Table<Voucher, string>;
  transactions!: Table<Transaction, string>;
  voucherBatches!: Table<VoucherBatch, string>;
  notifications!: Table<AppNotification, string>;
  auditLogs!: Table<AuditLog, string>;
  settings!: Table<SystemSettings, string>;
  profileMappings!: Table<ProfileMapping, string>;

  constructor() {
    super('TufanAlAqsaDemoDB_v1');
    this.version(1).stores({
      users: 'id, &username, phone, role, status, createdAt',
      vouchers: 'id, &username, category, status, batchId, soldToUserId, soldAt',
      transactions: 'id, userId, type, createdAt, idempotencyKey',
      voucherBatches: 'id, importedAt',
      notifications: 'id, userId, targetRole, isRead, createdAt',
      auditLogs: 'id, actorId, action, targetType, createdAt',
      settings: 'id',
      profileMappings: 'id, &profileName, category',
    });
  }
}

export const db = new TufanAlAqsaDB();

function daysAgoIso(daysAgo: number, hourOffset = 10): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hourOffset, (daysAgo * 13) % 55, 0, 0);
  return d.toISOString();
}

export function createDefaultSettings(): SystemSettings {
  return {
    id: 'default',
    networkName: 'شبكة طوفان الأقصى',
    supportPhone: '784000499',
    currency: 'YER',
    timezone: 'Asia/Aden',
    enableDistributorSales: true,
    enableCustomerSales: true,
    defaultDistributorCreditLimit: 20000,
    defaultCustomerCreditLimit: 5000,
    creditWarningThresholdPercent: 80,
    lowStockThreshold: 5,
    showVoucherPasswordByDefault: false,
    enable80Alert: true,
    enableStockAlerts: true,
    enableRegistrationAlerts: true,
    version: '1.0.0',
  };
}

export function createDefaultMappings(): ProfileMapping[] {
  return [
    { id: 'map-100', profileName: 'CARD100', category: 100 },
    { id: 'map-200', profileName: 'CARD200', category: 200 },
    { id: 'map-300', profileName: 'CARD300', category: 300 },
    { id: 'map-500', profileName: 'CARD500', category: 500 },
    { id: 'map-1000', profileName: 'CARD1000', category: 1000 },
  ];
}

let seedPromise: Promise<void> | null = null;

export async function ensureDatabaseSeeded(): Promise<void> {
  if (seedPromise) return seedPromise;
  seedPromise = (async () => {
    const userCount = await db.users.count();
    if (userCount === 0) {
      await seedDemoData();
      return;
    }
    // Upgrade legacy short/passworded demo vouchers to 12-digit passwordless codes seamlessly
    const seedBatchVouchers = await db.vouchers.where('batchId').equals('BATCH-SEED-2027').toArray();
    const needsUpgrade = seedBatchVouchers.some((v) => v.username.length <= 10 || Boolean(v.password));
    if (needsUpgrade) {
      let upgradeSeq = 500001;
      await db.transaction('rw', [db.vouchers, db.transactions], async () => {
        for (const v of seedBatchVouchers) {
          const catCode = String(v.category).padStart(4, '0');
          const nextCode = v.username.length > 10 ? v.username : `78${catCode}${String(upgradeSeq++).padStart(6, '0')}`;
          const oldUsername = v.username;
          await db.vouchers.update(v.id, { username: nextCode, password: '' });
          if (v.saleTransactionId && oldUsername !== nextCode) {
            await db.transactions.update(v.saleTransactionId, {
              voucherUsername: nextCode,
              description: `شراء كرت إنترنت فئة ${v.category} ريال (${nextCode})`,
            });
          }
        }
      });
    }
  })();
  try {
    await seedPromise;
  } finally {
    seedPromise = null;
  }
}

export async function resetDemoDatabase(): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.users,
      db.vouchers,
      db.transactions,
      db.voucherBatches,
      db.notifications,
      db.auditLogs,
      db.settings,
      db.profileMappings,
    ],
    async () => {
      await Promise.all([
        db.users.clear(),
        db.vouchers.clear(),
        db.transactions.clear(),
        db.voucherBatches.clear(),
        db.notifications.clear(),
        db.auditLogs.clear(),
        db.settings.clear(),
        db.profileMappings.clear(),
      ]);
    },
  );
  await seedDemoData();
}

async function seedDemoData(): Promise<void> {
  const settings = createDefaultSettings();
  const mappings = createDefaultMappings();

  const users: User[] = [
    {
      id: 'usr-admin-1',
      fullName: 'مدير شبكة طوفان الأقصى',
      phone: '784000499',
      neighborhood: 'المركز الرئيسي',
      username: 'admin',
      password: '1234',
      role: 'ADMIN',
      status: 'ACTIVE',
      creditLimit: 0,
      outstandingDebt: 0,
      createdAt: daysAgoIso(45, 9),
      approvedAt: daysAgoIso(45, 9),
      approvedBy: 'النظام',
    },
    {
      id: 'usr-dealer-1',
      fullName: 'بقالة النور - خالد المعمري',
      phone: '771234501',
      neighborhood: 'حي التحرير',
      username: 'dealer01',
      password: '1234',
      role: 'DISTRIBUTOR',
      status: 'ACTIVE',
      creditLimit: 20000,
      outstandingDebt: 5000,
      createdAt: daysAgoIso(22, 10),
      approvedAt: daysAgoIso(22, 11),
      approvedBy: 'admin',
      lastAlertThreshold: 0,
    },
    {
      id: 'usr-dealer-2',
      fullName: 'سوبرماركت الأمان - عبدالله الصبري',
      phone: '771234502',
      neighborhood: 'حي السبعين',
      username: 'dealer02',
      password: '1234',
      role: 'DISTRIBUTOR',
      status: 'ACTIVE',
      creditLimit: 10000,
      outstandingDebt: 8500, // 85% -> triggers 80% warning!
      createdAt: daysAgoIso(18, 12),
      approvedAt: daysAgoIso(18, 13),
      approvedBy: 'admin',
      lastAlertThreshold: 80,
    },
    {
      id: 'usr-customer-1',
      fullName: 'أحمد صالح الحاج',
      phone: '771234503',
      neighborhood: 'حي الوحدة',
      username: 'customer01',
      password: '1234',
      role: 'CUSTOMER',
      status: 'ACTIVE',
      creditLimit: 5000,
      outstandingDebt: 1000,
      createdAt: daysAgoIso(14, 15),
      approvedAt: daysAgoIso(14, 16),
      approvedBy: 'admin',
      lastAlertThreshold: 0,
    },
    {
      id: 'usr-pending-1',
      fullName: 'بقالة الإحسان - محمد الشرعبي',
      phone: '771234510',
      neighborhood: 'حي الصافية',
      username: 'dealer_new01',
      password: 'Demo@2027',
      role: 'DISTRIBUTOR',
      status: 'PENDING',
      creditLimit: 0,
      outstandingDebt: 0,
      createdAt: daysAgoIso(0, 8),
    },
    {
      id: 'usr-pending-2',
      fullName: 'سالم يحيى العولقي',
      phone: '771234511',
      neighborhood: 'حي حدة',
      username: 'cust_new01',
      password: 'Demo@2027',
      role: 'CUSTOMER',
      status: 'PENDING',
      creditLimit: 0,
      outstandingDebt: 0,
      createdAt: daysAgoIso(0, 9),
    },
  ];

  const initialBatchId = 'BATCH-SEED-2027';
  const vouchers: Voucher[] = [];
  let seq = 500001;

  // 20 AVAILABLE vouchers per each of the 5 categories (100 available total)
  // 12-digit numeric card codes (> 10 digits), username-only with no password
  for (const catInfo of VOUCHER_CATEGORIES) {
    const catPrefix = String(catInfo.category).padStart(4, '0');
    for (let i = 1; i <= 20; i++) {
      const code = `78${catPrefix}${String(seq++).padStart(6, '0')}`;
      vouchers.push({
        id: `VCH-${catInfo.category}-${String(i).padStart(3, '0')}`,
        username: code,
        password: '',
        category: catInfo.category,
        price: catInfo.price,
        profile: catInfo.profile,
        batchId: initialBatchId,
        status: 'AVAILABLE',
        createdAt: daysAgoIso(10, 8),
      });
    }
  }

  // Historical sold vouchers & exact matching transactions so debt math reconciles 100%:
  // dealer01: purchases = 8,000, payments = 3,000 => outstandingDebt = 5,000
  // dealer02: purchases = 11,500, payments = 3,000 => outstandingDebt = 8,500
  // customer01: purchases = 1,500, payments = 500 => outstandingDebt = 1,000
  const transactions: Transaction[] = [];

  interface SeedSaleSpec {
    user: User;
    category: VoucherCategory;
    daysAgo: number;
    hour: number;
  }

  const dealer1 = users[1];
  const dealer2 = users[2];
  const customer1 = users[3];

  const seedLedger: Array<
    | { kind: 'SALE'; spec: SeedSaleSpec }
    | { kind: 'PAYMENT'; user: User; amount: number; method: 'CASH' | 'TRANSFER'; receipt: string; daysAgo: number; hour: number }
  > = [
    // Day 6 ago
    { kind: 'SALE', spec: { user: dealer1, category: 1000, daysAgo: 6, hour: 10 } },
    { kind: 'SALE', spec: { user: dealer1, category: 1000, daysAgo: 6, hour: 11 } },
    { kind: 'SALE', spec: { user: dealer2, category: 1000, daysAgo: 6, hour: 13 } },
    { kind: 'SALE', spec: { user: dealer2, category: 1000, daysAgo: 6, hour: 14 } },
    { kind: 'SALE', spec: { user: customer1, category: 500, daysAgo: 6, hour: 16 } },

    // Day 5 ago
    { kind: 'SALE', spec: { user: dealer1, category: 500, daysAgo: 5, hour: 9 } },
    { kind: 'SALE', spec: { user: dealer1, category: 500, daysAgo: 5, hour: 12 } },
    { kind: 'SALE', spec: { user: dealer2, category: 1000, daysAgo: 5, hour: 14 } },
    { kind: 'SALE', spec: { user: dealer2, category: 500, daysAgo: 5, hour: 15 } },
    { kind: 'SALE', spec: { user: dealer2, category: 500, daysAgo: 5, hour: 17 } },

    // Day 4 ago
    { kind: 'SALE', spec: { user: dealer1, category: 1000, daysAgo: 4, hour: 10 } },
    { kind: 'SALE', spec: { user: dealer1, category: 500, daysAgo: 4, hour: 11 } },
    { kind: 'PAYMENT', user: dealer1, amount: 3000, method: 'CASH', receipt: 'RCP-2027-001', daysAgo: 4, hour: 15 },
    { kind: 'SALE', spec: { user: dealer2, category: 1000, daysAgo: 4, hour: 16 } },
    { kind: 'SALE', spec: { user: dealer2, category: 1000, daysAgo: 4, hour: 18 } },

    // Day 3 ago
    { kind: 'SALE', spec: { user: dealer2, category: 1000, daysAgo: 3, hour: 9 } },
    { kind: 'SALE', spec: { user: dealer2, category: 500, daysAgo: 3, hour: 12 } },
    { kind: 'PAYMENT', user: dealer2, amount: 3000, method: 'TRANSFER', receipt: 'RCP-2027-002', daysAgo: 3, hour: 14 },
    { kind: 'SALE', spec: { user: customer1, category: 300, daysAgo: 3, hour: 17 } },
    { kind: 'SALE', spec: { user: customer1, category: 200, daysAgo: 3, hour: 19 } },

    // Day 2 ago
    { kind: 'SALE', spec: { user: dealer1, category: 1000, daysAgo: 2, hour: 10 } },
    { kind: 'SALE', spec: { user: dealer1, category: 500, daysAgo: 2, hour: 13 } },
    { kind: 'SALE', spec: { user: dealer2, category: 1000, daysAgo: 2, hour: 15 } },
    { kind: 'SALE', spec: { user: dealer2, category: 500, daysAgo: 2, hour: 18 } },
    { kind: 'PAYMENT', user: customer1, amount: 500, method: 'CASH', receipt: 'RCP-2027-003', daysAgo: 2, hour: 20 },

    // Day 1 ago
    { kind: 'SALE', spec: { user: dealer1, category: 1000, daysAgo: 1, hour: 10 } },
    { kind: 'SALE', spec: { user: dealer1, category: 500, daysAgo: 1, hour: 14 } },
    { kind: 'SALE', spec: { user: dealer2, category: 1000, daysAgo: 1, hour: 16 } },
    { kind: 'SALE', spec: { user: dealer2, category: 500, daysAgo: 1, hour: 19 } },
    { kind: 'SALE', spec: { user: customer1, category: 500, daysAgo: 1, hour: 20 } },

    // Today (0 days ago)
    { kind: 'SALE', spec: { user: dealer1, category: 300, daysAgo: 0, hour: 9 } },
    { kind: 'SALE', spec: { user: dealer1, category: 200, daysAgo: 0, hour: 10 } },
    { kind: 'SALE', spec: { user: dealer2, category: 500, daysAgo: 0, hour: 11 } },
    { kind: 'SALE', spec: { user: dealer2, category: 500, daysAgo: 0, hour: 12 } },
  ];

  // Track running debt per user to match final outstandingDebt precisely
  const runningDebt: Record<string, number> = {
    [dealer1.id]: 0,
    [dealer2.id]: 0,
    [customer1.id]: 0,
  };

  let txNum = 1001;
  let soldVoucherNum = 1;

  for (const item of seedLedger) {
    if (item.kind === 'SALE') {
      const { user, category, daysAgo, hour } = item.spec;
      const txId = `TRX-${txNum++}`;
      const vchId = `VCH-SOLD-${String(soldVoucherNum).padStart(3, '0')}`;
      const vchUsername = `79${String(category).padStart(4, '0')}${String(800000 + soldVoucherNum).padStart(6, '0')}`;
      const vchPassword = '';
      soldVoucherNum++;

      const createdAt = daysAgoIso(daysAgo, hour);
      const debtBefore = runningDebt[user.id];
      const debtAfter = debtBefore + category;
      runningDebt[user.id] = debtAfter;

      vouchers.push({
        id: vchId,
        username: vchUsername,
        password: vchPassword,
        category,
        price: category,
        profile: `CARD${category}`,
        batchId: initialBatchId,
        status: 'SOLD',
        soldToUserId: user.id,
        soldToName: user.fullName,
        soldAt: createdAt,
        saleTransactionId: txId,
        createdAt: daysAgoIso(10, 8),
      });

      transactions.push({
        id: txId,
        userId: user.id,
        userName: user.fullName,
        userRole: user.role,
        type: 'SALE',
        amount: category,
        voucherId: vchId,
        voucherUsername: vchUsername,
        voucherCategory: category,
        description: `شراء كرت إنترنت فئة ${category} ريال (${vchUsername})`,
        debtBefore,
        debtAfter,
        createdBy: user.username,
        createdAt,
      });
    } else {
      const txId = `PAY-${txNum++}`;
      const createdAt = daysAgoIso(item.daysAgo, item.hour);
      const debtBefore = runningDebt[item.user.id];
      const debtAfter = Math.max(0, debtBefore - item.amount);
      runningDebt[item.user.id] = debtAfter;

      transactions.push({
        id: txId,
        userId: item.user.id,
        userName: item.user.fullName,
        userRole: item.user.role,
        type: 'PAYMENT',
        amount: item.amount,
        paymentMethod: item.method,
        receiptNumber: item.receipt,
        description: `تحصيل دفعة سداد (${item.method === 'CASH' ? 'نقداً' : 'تحويل'}) — إيصال ${item.receipt}`,
        debtBefore,
        debtAfter,
        createdBy: 'admin',
        createdAt,
      });
    }
  }

  // Sync user debts exactly from seedLedger totals
  dealer1.outstandingDebt = runningDebt[dealer1.id]; // 5000
  dealer2.outstandingDebt = runningDebt[dealer2.id]; // 8500
  customer1.outstandingDebt = runningDebt[customer1.id]; // 1000

  const batch: VoucherBatch = {
    id: initialBatchId,
    fileName: 'tufan-initial-vouchers-2027.csv',
    totalRecords: vouchers.length,
    importedRecords: vouchers.length,
    duplicateRecords: 0,
    invalidRecords: 0,
    unclassifiedRecords: 0,
    importedAt: daysAgoIso(10, 8),
    importedBy: 'admin',
  };

  const notifications: AppNotification[] = [
    {
      id: 'NTF-001',
      targetRole: 'ADMIN',
      type: 'NEW_REGISTRATION',
      title: 'طلب تسجيل موزع جديد',
      message: 'تقدم بقالة الإحسان - محمد الشرعبي بطلب تسجيل حساب موزع وهو بانتظار المراجعة.',
      isRead: false,
      createdAt: daysAgoIso(0, 8),
    },
    {
      id: 'NTF-002',
      targetRole: 'ADMIN',
      type: 'NEW_REGISTRATION',
      title: 'طلب تسجيل عميل جديد',
      message: 'تقدم سالم يحيى العولقي بطلب تسجيل حساب عميل وهو بانتظار المراجعة.',
      isRead: false,
      createdAt: daysAgoIso(0, 9),
    },
    {
      id: 'NTF-003',
      targetRole: 'ADMIN',
      type: 'CREDIT_80',
      title: 'قارب على انتهاء الرصيد (85%)',
      message: 'وصلت مديونية الموزع سوبرماركت الأمان (dealer02) إلى 8,500 ريال من سقف 10,000 ريال.',
      isRead: false,
      createdAt: daysAgoIso(0, 12),
    },
    {
      id: 'NTF-004',
      userId: dealer2.id,
      targetRole: 'DISTRIBUTOR',
      type: 'CREDIT_80',
      title: 'تنبيه استهلاك السقف الائتماني',
      message: 'تنبيه: قارب رصيدك المتاح على الانتهاء (استهلاك 85%). يرجى تسديد جزء من المديونية.',
      isRead: false,
      createdAt: daysAgoIso(0, 12),
    },
  ];

  const auditLogs: AuditLog[] = [
    {
      id: 'AUD-001',
      actorId: 'usr-admin-1',
      actorName: 'مدير شبكة طوفان الأقصى',
      actorRole: 'ADMIN',
      action: 'IMPORT_BATCH',
      targetType: 'BATCH',
      targetId: initialBatchId,
      newValue: `${vouchers.length} كرت`,
      details: 'استيراد دفعة الكروت الافتراضية لجميع الفئات الخمس (100 - 1000 ريال)',
      createdAt: daysAgoIso(10, 8),
    },
    {
      id: 'AUD-002',
      actorId: 'usr-admin-1',
      actorName: 'مدير شبكة طوفان الأقصى',
      actorRole: 'ADMIN',
      action: 'PAYMENT_RECORDED',
      targetType: 'USER',
      targetId: dealer1.id,
      previousValue: '4,500 ريال',
      newValue: '1,500 ريال',
      details: 'تسجيل دفعة سداد بمبلغ 3,000 ريال نقداً — إيصال RCP-2027-001',
      createdAt: daysAgoIso(4, 15),
    },
    {
      id: 'AUD-003',
      actorId: 'usr-admin-1',
      actorName: 'مدير شبكة طوفان الأقصى',
      actorRole: 'ADMIN',
      action: 'PAYMENT_RECORDED',
      targetType: 'USER',
      targetId: dealer2.id,
      previousValue: '7,500 ريال',
      newValue: '4,500 ريال',
      details: 'تسجيل دفعة سداد بمبلغ 3,000 ريال تحويل — إيصال RCP-2027-002',
      createdAt: daysAgoIso(3, 14),
    },
  ];

  await db.transaction(
    'rw',
    [
      db.users,
      db.vouchers,
      db.transactions,
      db.voucherBatches,
      db.notifications,
      db.auditLogs,
      db.settings,
      db.profileMappings,
    ],
    async () => {
      await db.settings.put(settings);
      await db.profileMappings.bulkPut(mappings);
      await db.users.bulkPut(users);
      await db.voucherBatches.put(batch);
      await db.vouchers.bulkPut(vouchers);
      await db.transactions.bulkPut(transactions);
      await db.notifications.bulkPut(notifications);
      await db.auditLogs.bulkPut(auditLogs);
    },
  );
}
