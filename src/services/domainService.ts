import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  firestore,
  handleFirestoreError,
  isBootstrapAdminEmail,
  OperationType,
  stripUndefined,
} from '../lib/firebase';
import {
  DEFAULT_SYSTEM_SETTINGS,
  EMPTY_STOCK_SUMMARY,
  VOUCHER_CATEGORIES,
  type AppNotification,
  type AuditLog,
  type PaymentMethod,
  type ProfileMapping,
  type StockSummary,
  type SystemSettings,
  type Transaction,
  type User,
  type UserRole,
  type Voucher,
  type VoucherBatch,
  type VoucherCategory,
  type VoucherStatus,
} from '../types/models';

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function generate12DigitCardCode(): string {
  const firstDigit = Math.floor(1 + Math.random() * 9).toString();
  let rest = '';
  for (let i = 0; i < 11; i++) {
    rest += Math.floor(Math.random() * 10).toString();
  }
  return firstDigit + rest;
}

const LOCAL_HOTSPOT_CARDS_KEY = 'tofan_cloud_sold_vouchers';

function saveLocalHotspotVoucher(voucher: Voucher): void {
  try {
    const raw = localStorage.getItem(LOCAL_HOTSPOT_CARDS_KEY);
    const list: Array<{ username: string; category: number; profile: string; status: string }> =
      raw ? JSON.parse(raw) : [];
    const filtered = list.filter((item) => item.username !== voucher.username);
    filtered.unshift({
      username: voucher.username,
      category: voucher.category,
      profile: voucher.profile,
      status: voucher.status,
    });
    localStorage.setItem(LOCAL_HOTSPOT_CARDS_KEY, JSON.stringify(filtered.slice(0, 100)));
  } catch {
    // Ignore storage quota errors
  }
}

export function checkHotspotVoucherLocal(code: string): {
  found: boolean;
  valid: boolean;
  message: string;
  category?: number;
  profile?: string;
} {
  const cleaned = code.trim();
  if (!cleaned) {
    return { found: false, valid: false, message: 'يرجى إدخال رقم الكرت للتحقق.' };
  }
  try {
    const raw = localStorage.getItem(LOCAL_HOTSPOT_CARDS_KEY);
    const list: Array<{ username: string; category: number; profile: string; status: string }> =
      raw ? JSON.parse(raw) : [];
    const match = list.find((v) => v.username === cleaned);
    if (match) {
      return {
        found: true,
        valid: match.status === 'SOLD' || match.status === 'AVAILABLE',
        category: match.category,
        profile: match.profile,
        message: `الكرت صالح — فئة ${match.category} ريال (${match.profile}). يمكنك استخدامه مباشرة في صفحة تسجيل الدخول للشبكة.`,
      };
    }
  } catch {
    // Ignore
  }
  if (/^\d{10,16}$/.test(cleaned)) {
    return {
      found: false,
      valid: false,
      message:
        'تنسيق رقم الكرت سليم، ولكن لم يتم العثور عليه في مشتريات هذا الجهاز. للتحقق من سجل السحابة يرجى تسجيل الدخول بحسابك.',
    };
  }
  return {
    found: false,
    valid: false,
    message: 'رقم الكرت غير صحيح. كروت الشبكة تتكون من أرقام فقط (10 أرقام فأكثر) بدون كلمة مرور.',
  };
}

export function getStockForCategory(summary: StockSummary | null, category: VoucherCategory): number {
  if (!summary) return 0;
  switch (category) {
    case 100:
      return summary.c100;
    case 200:
      return summary.c200;
    case 300:
      return summary.c300;
    case 500:
      return summary.c500;
    case 1000:
      return summary.c1000;
  }
}

function stockKey(category: VoucherCategory): keyof Pick<StockSummary, 'c100' | 'c200' | 'c300' | 'c500' | 'c1000'> {
  return `c${category}` as 'c100' | 'c200' | 'c300' | 'c500' | 'c1000';
}

export async function getSystemSettingsOnce(): Promise<SystemSettings> {
  try {
    const snap = await getDoc(doc(firestore, 'settings', 'default'));
    if (snap.exists()) {
      return snap.data() as SystemSettings;
    }
    return DEFAULT_SYSTEM_SETTINGS;
  } catch {
    return DEFAULT_SYSTEM_SETTINGS;
  }
}

export async function ensureAdminProfile(fbUser: FirebaseUser): Promise<User | null> {
  if (!isBootstrapAdminEmail(fbUser.email)) return null;
  const userRef = doc(firestore, 'users', fbUser.uid);
  const now = new Date().toISOString();
  try {
    const existingSnap = await getDoc(userRef);
    if (existingSnap.exists()) {
      return existingSnap.data() as User;
    }

    const adminUser: User = {
      id: fbUser.uid,
      email: fbUser.email || '',
      fullName: fbUser.displayName || 'مدير شبكة طوفان الأقصى',
      phone: DEFAULT_SYSTEM_SETTINGS.supportPhone,
      neighborhood: 'الإدارة المركزية',
      username: 'admin',
      role: 'ADMIN',
      status: 'ACTIVE',
      creditLimit: 0,
      outstandingDebt: 0,
      createdAt: now,
      updatedAt: now,
      approvedAt: now,
      approvedBy: fbUser.uid,
      lastAlertThreshold: 0,
    };

    await setDoc(userRef, stripUndefined(adminUser as unknown as Record<string, unknown>));

    // Persist in /admins registry
    await setDoc(doc(firestore, 'admins', fbUser.uid), {
      uid: fbUser.uid,
      email: fbUser.email || '',
      fullName: adminUser.fullName,
      createdAt: now,
    });

    // Ensure settings/default exists
    const settingsRef = doc(firestore, 'settings', 'default');
    const settingsSnap = await getDoc(settingsRef);
    if (!settingsSnap.exists()) {
      await setDoc(settingsRef, DEFAULT_SYSTEM_SETTINGS);
    }

    // Ensure stockSummary/counts exists
    const stockRef = doc(firestore, 'stockSummary', 'counts');
    const stockSnap = await getDoc(stockRef);
    if (!stockSnap.exists()) {
      await setDoc(stockRef, { ...EMPTY_STOCK_SUMMARY, updatedAt: now });
    }

    return adminUser;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${fbUser.uid}`);
  }
}

export async function registerNewAccount(input: {
  uid: string;
  email: string;
  fullName: string;
  phone: string;
  neighborhood: string;
  username: string;
  role: 'DISTRIBUTOR' | 'CUSTOMER';
}): Promise<{ ok: boolean; error?: string; user?: User }> {
  const now = new Date().toISOString();
  const userRef = doc(firestore, 'users', input.uid);

  try {
    const existing = await getDoc(userRef);
    if (existing.exists()) {
      return { ok: false, error: 'يوجد حساب مسجل مسبقاً لهذا البريد الإلكتروني.' };
    }

    const newUser: User = {
      id: input.uid,
      email: input.email.trim().toLowerCase(),
      fullName: input.fullName.trim(),
      phone: input.phone.trim(),
      neighborhood: input.neighborhood.trim(),
      username: input.username.trim().toLowerCase(),
      role: input.role,
      status: 'PENDING',
      creditLimit: 0,
      outstandingDebt: 0,
      createdAt: now,
      updatedAt: now,
      lastAlertThreshold: 0,
    };

    await setDoc(userRef, stripUndefined(newUser as unknown as Record<string, unknown>));

    // Non-blocking admin alert & audit log
    try {
      const notifId = makeId('notif');
      const notif: AppNotification = {
        id: notifId,
        userId: 'ADMIN',
        targetRole: 'ADMIN',
        type: 'NEW_REGISTRATION',
        title: 'طلب تسجيل حساب جديد',
        message: `تقدم ${newUser.fullName} بطلب إنشاء حساب ${
          newUser.role === 'DISTRIBUTOR' ? 'موزع' : 'عميل'
        } (${newUser.neighborhood} - ${newUser.phone}).`,
        isRead: false,
        createdAt: now,
      };
      await setDoc(doc(firestore, 'notifications', notifId), notif);

      const logId = makeId('log');
      const log: AuditLog = {
        id: logId,
        actorId: newUser.id,
        actorName: newUser.fullName,
        actorRole: newUser.role,
        action: 'USER_REGISTERED',
        targetType: 'USER',
        targetId: newUser.id,
        details: `تسجيل حساب جديد (${newUser.role}) بانتظار موافقة الإدارة.`,
        createdAt: now,
      };
      await setDoc(doc(firestore, 'auditLogs', logId), log);
    } catch {
      // Secondary alert failure shouldn't block registration
    }

    return { ok: true, user: newUser };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${input.uid}`);
  }
}

export async function purchaseVoucher(input: {
  userId: string;
  category: VoucherCategory;
}): Promise<{
  ok: boolean;
  error?: string;
  voucher?: Voucher;
  transaction?: Transaction;
  updatedUser?: User;
}> {
  const settings = await getSystemSettingsOnce();

  // Pick 1 candidate AVAILABLE voucher for this category (bounded limit(1), no composite index needed)
  let candidateId: string | null = null;
  try {
    const q = query(
      collection(firestore, 'vouchers'),
      where('status', '==', 'AVAILABLE'),
      where('category', '==', input.category),
      limit(1)
    );
    const snap = await getDocs(q);
    if (snap.empty) {
      return {
        ok: false,
        error: `عذراً، مخزون كروت فئة ${input.category} ريال غير متوفر حالياً.`,
      };
    }
    candidateId = snap.docs[0].id;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'vouchers');
  }

  const txId = makeId('tx');
  const now = new Date().toISOString();

  try {
    const txResult = await runTransaction(firestore, async (tx) => {
      const userRef = doc(firestore, 'users', input.userId);
      const voucherRef = doc(firestore, 'vouchers', candidateId!);
      const stockRef = doc(firestore, 'stockSummary', 'counts');

      const [userSnap, voucherSnap, stockSnap] = await Promise.all([
        tx.get(userRef),
        tx.get(voucherRef),
        tx.get(stockRef),
      ]);

      if (!userSnap.exists()) {
        throw new Error('APP:لم يتم العثور على بيانات الحساب.');
      }
      const user = userSnap.data() as User;

      if (user.status !== 'ACTIVE') {
        throw new Error('APP:حسابك غير مفعل حالياً ولا يمكن إتمام الشراء.');
      }
      if (user.role === 'DISTRIBUTOR' && !settings.enableDistributorSales) {
        throw new Error('APP:البيع الآلي للموزعين متوقف مؤقتاً من قبل الإدارة.');
      }
      if (user.role === 'CUSTOMER' && !settings.enableCustomerSales) {
        throw new Error('APP:البيع الآلي للعملاء متوقف مؤقتاً من قبل الإدارة.');
      }

      if (!voucherSnap.exists()) {
        throw new Error('APP:لم يتم العثور على الكرت المختار، يرجى المحاولة مرة أخرى.');
      }
      const voucher = voucherSnap.data() as Voucher;
      if (voucher.status !== 'AVAILABLE') {
        throw new Error('APP:تم شراء هذا الكرت للتو بواسطة مستخدم آخر، يرجى المحاولة مجدداً.');
      }

      const debtBefore = user.outstandingDebt;
      const debtAfter = debtBefore + voucher.price;
      if (debtAfter > user.creditLimit) {
        const remaining = Math.max(0, user.creditLimit - debtBefore);
        throw new Error(
          `APP:السقف الائتماني غير كافٍ. المتبقي لك هو ${remaining.toLocaleString()} ريال بينما سعر الكرت ${voucher.price.toLocaleString()} ريال.`
        );
      }

      const usagePercent = user.creditLimit > 0 ? Math.round((debtAfter / user.creditLimit) * 100) : 0;
      let newAlertThreshold = user.lastAlertThreshold ?? 0;
      if (usagePercent >= 100) newAlertThreshold = 100;
      else if (usagePercent >= settings.creditWarningThresholdPercent && newAlertThreshold < 80) {
        newAlertThreshold = 80;
      }

      const saleTx: Transaction = {
        id: txId,
        userId: user.id,
        userName: user.fullName,
        userRole: user.role,
        type: 'SALE',
        amount: voucher.price,
        voucherId: voucher.id,
        voucherUsername: voucher.username,
        voucherCategory: voucher.category,
        description: `شراء كرت فئة ${voucher.category} ريال (${voucher.profile}) — رقم الكرت: ${voucher.username}`,
        debtBefore,
        debtAfter,
        createdBy: user.id,
        createdAt: now,
        idempotencyKey: txId,
      };

      const soldVoucher: Voucher = {
        ...voucher,
        status: 'SOLD',
        soldToUserId: user.id,
        soldToName: user.fullName,
        soldAt: now,
        saleTransactionId: txId,
        updatedAt: now,
      };

      const updatedUser: User = {
        ...user,
        outstandingDebt: debtAfter,
        lastAlertThreshold: newAlertThreshold,
        lastSaleTxId: txId,
        updatedAt: now,
      };

      tx.set(doc(firestore, 'transactions', txId), stripUndefined(saleTx as unknown as Record<string, unknown>));
      tx.update(voucherRef, {
        status: 'SOLD',
        soldToUserId: user.id,
        soldToName: user.fullName,
        soldAt: now,
        saleTransactionId: txId,
        updatedAt: now,
      });
      tx.update(userRef, {
        outstandingDebt: debtAfter,
        lastAlertThreshold: newAlertThreshold,
        lastSaleTxId: txId,
        updatedAt: now,
      });

      let remainingStockAfter: number | null = null;
      if (stockSnap.exists()) {
        const summary = stockSnap.data() as StockSummary;
        const key = stockKey(voucher.category);
        const currentCount = summary[key];
        if (currentCount > 0) {
          remainingStockAfter = currentCount - 1;
          tx.update(stockRef, {
            [key]: remainingStockAfter,
            updatedAt: now,
          });
        }
      }

      return {
        voucher: soldVoucher,
        transaction: saleTx,
        updatedUser,
        prevAlertThreshold: user.lastAlertThreshold ?? 0,
        usagePercent,
        remainingStockAfter,
      };
    });

    // Save locally so the buyer can also test logging into `/` Hotspot page right away
    saveLocalHotspotVoucher(txResult.voucher);

    // Fire post-commit notifications & audit log (non-blocking)
    try {
      const batch = writeBatch(firestore);

      const saleNotifId = makeId('notif');
      batch.set(doc(firestore, 'notifications', saleNotifId), {
        id: saleNotifId,
        userId: txResult.updatedUser.id,
        targetRole: txResult.updatedUser.role,
        type: 'SALE_SUCCESS',
        title: `تم شراء كرت فئة ${txResult.voucher.category} ريال`,
        message: `رقم الكرت: ${txResult.voucher.username} — الرصيد المتبقي لك: ${Math.max(
          0,
          txResult.updatedUser.creditLimit - txResult.updatedUser.outstandingDebt
        ).toLocaleString()} ريال.`,
        isRead: false,
        createdAt: now,
      } satisfies AppNotification);

      if (settings.enable80Alert && txResult.usagePercent >= 100 && txResult.prevAlertThreshold < 100) {
        const nUser = makeId('notif');
        const nAdmin = makeId('notif');
        batch.set(doc(firestore, 'notifications', nUser), {
          id: nUser,
          userId: txResult.updatedUser.id,
          targetRole: txResult.updatedUser.role,
          type: 'CREDIT_100',
          title: 'تنبيه: تم استهلاك 100% من السقف الائتماني',
          message: 'بلغت مديونيتك الحد الأقصى للسقف. يرجى السداد لتتمكن من شراء كروت جديدة.',
          isRead: false,
          createdAt: now,
        } satisfies AppNotification);
        batch.set(doc(firestore, 'notifications', nAdmin), {
          id: nAdmin,
          userId: 'ADMIN',
          targetRole: 'ADMIN',
          type: 'CREDIT_100',
          title: `بلوغ السقف 100% — ${txResult.updatedUser.fullName}`,
          message: `استهلك ${txResult.updatedUser.fullName} كامل سقفه الائتماني (${txResult.updatedUser.creditLimit.toLocaleString()} ريال).`,
          isRead: false,
          createdAt: now,
        } satisfies AppNotification);
      } else if (
        settings.enable80Alert &&
        txResult.usagePercent >= settings.creditWarningThresholdPercent &&
        txResult.prevAlertThreshold < 80
      ) {
        const nUser = makeId('notif');
        const nAdmin = makeId('notif');
        batch.set(doc(firestore, 'notifications', nUser), {
          id: nUser,
          userId: txResult.updatedUser.id,
          targetRole: txResult.updatedUser.role,
          type: 'CREDIT_80',
          title: `تنبيه: تجاوزت ${txResult.usagePercent}% من سقفك`,
          message: `مديونيتك الحالية ${txResult.updatedUser.outstandingDebt.toLocaleString()} ريال من أصل ${txResult.updatedUser.creditLimit.toLocaleString()} ريال.`,
          isRead: false,
          createdAt: now,
        } satisfies AppNotification);
        batch.set(doc(firestore, 'notifications', nAdmin), {
          id: nAdmin,
          userId: 'ADMIN',
          targetRole: 'ADMIN',
          type: 'CREDIT_80',
          title: `تنبيه سقف 80% — ${txResult.updatedUser.fullName}`,
          message: `تجاوز ${txResult.updatedUser.fullName} نسبة ${txResult.usagePercent}% من سقفه الائتماني.`,
          isRead: false,
          createdAt: now,
        } satisfies AppNotification);
      }

      if (
        settings.enableStockAlerts &&
        txResult.remainingStockAfter !== null &&
        txResult.remainingStockAfter <= settings.lowStockThreshold
      ) {
        const nStock = makeId('notif');
        batch.set(doc(firestore, 'notifications', nStock), {
          id: nStock,
          userId: 'ADMIN',
          targetRole: 'ADMIN',
          type: txResult.remainingStockAfter === 0 ? 'OUT_OF_STOCK' : 'LOW_STOCK',
          title:
            txResult.remainingStockAfter === 0
              ? `نفاد مخزون فئة ${txResult.voucher.category} ريال`
              : `انخفاض مخزون فئة ${txResult.voucher.category} ريال`,
          message:
            txResult.remainingStockAfter === 0
              ? `نفدت جميع الكروت المتاحة لفئة ${txResult.voucher.category} ريال. يرجى استيراد دفعة جديدة.`
              : `تبقى ${txResult.remainingStockAfter} كروت فقط من فئة ${txResult.voucher.category} ريال.`,
          isRead: false,
          createdAt: now,
        } satisfies AppNotification);
      }

      const logId = makeId('log');
      batch.set(doc(firestore, 'auditLogs', logId), {
        id: logId,
        actorId: txResult.updatedUser.id,
        actorName: txResult.updatedUser.fullName,
        actorRole: txResult.updatedUser.role,
        action: 'VOUCHER_PURCHASED',
        targetType: 'VOUCHER',
        targetId: txResult.voucher.id,
        details: `شراء كرت فئة ${txResult.voucher.category} ريال (${txResult.voucher.username}) بمبلغ ${txResult.voucher.price} ريال.`,
        createdAt: now,
      } satisfies AuditLog);

      await batch.commit();
    } catch {
      // Ignore secondary logging/notification errors after atomic sale commit
    }

    return {
      ok: true,
      voucher: txResult.voucher,
      transaction: txResult.transaction,
      updatedUser: txResult.updatedUser,
    };
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('APP:')) {
      return { ok: false, error: err.message.replace(/^APP:/, '') };
    }
    handleFirestoreError(err, OperationType.WRITE, `vouchers/${candidateId}`);
  }
}

export async function approveUserRegistration(input: {
  admin: User;
  targetUserId: string;
  creditLimit: number;
  notes?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const now = new Date().toISOString();
  const userRef = doc(firestore, 'users', input.targetUserId);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) return { ok: false, error: 'الحساب غير موجود.' };
    const target = snap.data() as User;

    const cleanLimit = Math.max(0, Math.round(input.creditLimit));
    const updatedFields: Record<string, unknown> = {
      status: 'ACTIVE',
      creditLimit: cleanLimit,
      approvedAt: now,
      approvedBy: input.admin.id,
      updatedAt: now,
    };
    if (input.notes?.trim()) {
      updatedFields.notes = input.notes.trim();
    }

    const batch = writeBatch(firestore);
    batch.update(userRef, updatedFields);

    const txId = makeId('tx');
    const txDoc: Transaction = {
      id: txId,
      userId: target.id,
      userName: target.fullName,
      userRole: target.role,
      type: 'CREDIT_LIMIT_CHANGE',
      amount: cleanLimit,
      description: `اعتماد الحساب وتعيين السقف الائتماني المبدئي بمبلغ ${cleanLimit.toLocaleString()} ريال`,
      debtBefore: target.outstandingDebt,
      debtAfter: target.outstandingDebt,
      creditLimitBefore: target.creditLimit,
      creditLimitAfter: cleanLimit,
      createdBy: input.admin.id,
      createdAt: now,
    };
    batch.set(doc(firestore, 'transactions', txId), stripUndefined(txDoc as unknown as Record<string, unknown>));

    const notifId = makeId('notif');
    batch.set(doc(firestore, 'notifications', notifId), {
      id: notifId,
      userId: target.id,
      targetRole: target.role,
      type: 'ACCOUNT_APPROVED',
      title: 'تمت الموافقة على تفعيل حسابك',
      message: `مرحباً ${target.fullName}! تم اعتماد حسابك بسقف ائتماني ${cleanLimit.toLocaleString()} ريال. يمكنك الآن شراء الكروت مباشرة.`,
      isRead: false,
      createdAt: now,
    } satisfies AppNotification);

    const logId = makeId('log');
    batch.set(doc(firestore, 'auditLogs', logId), {
      id: logId,
      actorId: input.admin.id,
      actorName: input.admin.fullName,
      actorRole: 'ADMIN',
      action: 'USER_APPROVED',
      targetType: 'USER',
      targetId: target.id,
      previousValue: target.status,
      newValue: `ACTIVE (limit: ${cleanLimit})`,
      details: `اعتماد حساب ${target.fullName} بسقف ${cleanLimit.toLocaleString()} ريال.`,
      createdAt: now,
    } satisfies AuditLog);

    await batch.commit();
    return { ok: true };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${input.targetUserId}`);
  }
}

export async function rejectUserRegistration(input: {
  admin: User;
  targetUserId: string;
  reason: string;
}): Promise<{ ok: boolean; error?: string }> {
  const now = new Date().toISOString();
  const userRef = doc(firestore, 'users', input.targetUserId);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) return { ok: false, error: 'الحساب غير موجود.' };
    const target = snap.data() as User;

    const batch = writeBatch(firestore);
    batch.update(userRef, {
      status: 'REJECTED',
      rejectedReason: input.reason.trim() || 'لم يتم استيفاء الشروط',
      updatedAt: now,
    });

    const notifId = makeId('notif');
    batch.set(doc(firestore, 'notifications', notifId), {
      id: notifId,
      userId: target.id,
      targetRole: target.role,
      type: 'ACCOUNT_REJECTED',
      title: 'تحديث بخصوص طلب التسجيل',
      message: `تم رفض طلب تفعيل الحساب. السبب: ${input.reason.trim() || 'لم يتم استيفاء الشروط'}.`,
      isRead: false,
      createdAt: now,
    } satisfies AppNotification);

    const logId = makeId('log');
    batch.set(doc(firestore, 'auditLogs', logId), {
      id: logId,
      actorId: input.admin.id,
      actorName: input.admin.fullName,
      actorRole: 'ADMIN',
      action: 'USER_REJECTED',
      targetType: 'USER',
      targetId: target.id,
      previousValue: target.status,
      newValue: 'REJECTED',
      details: `رفض طلب ${target.fullName}: ${input.reason.trim()}`,
      createdAt: now,
    } satisfies AuditLog);

    await batch.commit();
    return { ok: true };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${input.targetUserId}`);
  }
}

export async function deleteUserAccount(input: {
  admin: User;
  targetUserId: string;
}): Promise<{ ok: boolean; error?: string }> {
  const now = new Date().toISOString();
  const userRef = doc(firestore, 'users', input.targetUserId);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) return { ok: false, error: 'الحساب غير موجود.' };
    const target = snap.data() as User;

    if (target.role === 'ADMIN') {
      return { ok: false, error: 'لا يمكن حذف حساب المدير.' };
    }
    if (target.outstandingDebt > 0) {
      return {
        ok: false,
        error: `لا يمكن حذف هذا الحساب لوجود مديونية قائمة بمبلغ ${target.outstandingDebt.toLocaleString()} ريال. يرجى تسوية المديونية أولاً.`,
      };
    }

    await deleteDoc(userRef);

    const logId = makeId('log');
    await setDoc(doc(firestore, 'auditLogs', logId), {
      id: logId,
      actorId: input.admin.id,
      actorName: input.admin.fullName,
      actorRole: 'ADMIN',
      action: 'USER_DELETED',
      targetType: 'USER',
      targetId: target.id,
      previousValue: `${target.fullName} (${target.role})`,
      newValue: 'DELETED',
      details: `حذف حساب ${target.fullName} (${target.phone}) بشكل نهائي من السحابة.`,
      createdAt: now,
    } satisfies AuditLog);

    return { ok: true };
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${input.targetUserId}`);
  }
}

export async function recordPayment(input: {
  admin: User;
  targetUserId: string;
  amount: number;
  method: PaymentMethod;
  receiptNumber?: string;
  notes?: string;
}): Promise<{ ok: boolean; error?: string; transaction?: Transaction }> {
  const cleanAmount = Math.round(input.amount);
  if (cleanAmount <= 0) {
    return { ok: false, error: 'يرجى إدخال مبلغ سداد صحيح أكبر من صفر.' };
  }

  const now = new Date().toISOString();
  const txId = makeId('tx');

  try {
    const result = await runTransaction(firestore, async (tx) => {
      const userRef = doc(firestore, 'users', input.targetUserId);
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) throw new Error('APP:الحساب غير موجود.');
      const user = userSnap.data() as User;

      if (cleanAmount > user.outstandingDebt) {
        throw new Error(
          `APP:مبلغ السداد (${cleanAmount.toLocaleString()} ريال) يتجاوز المديونية الحالية (${user.outstandingDebt.toLocaleString()} ريال).`
        );
      }

      const debtBefore = user.outstandingDebt;
      const debtAfter = debtBefore - cleanAmount;
      const newUsagePercent =
        user.creditLimit > 0 ? Math.round((debtAfter / user.creditLimit) * 100) : 0;
      const resetThreshold = newUsagePercent < 80 ? 0 : user.lastAlertThreshold ?? 0;

      const payTx: Transaction = {
        id: txId,
        userId: user.id,
        userName: user.fullName,
        userRole: user.role,
        type: 'PAYMENT',
        amount: cleanAmount,
        paymentMethod: input.method,
        receiptNumber: input.receiptNumber?.trim() || undefined,
        description:
          input.notes?.trim() ||
          `تسديد دفعة (${input.method === 'CASH' ? 'نقداً' : input.method === 'TRANSFER' ? 'حوالة' : 'أخرى'})${
            input.receiptNumber?.trim() ? ` — سند رقم ${input.receiptNumber.trim()}` : ''
          }`,
        debtBefore,
        debtAfter,
        createdBy: input.admin.id,
        createdAt: now,
      };

      tx.update(userRef, {
        outstandingDebt: debtAfter,
        lastAlertThreshold: resetThreshold,
        updatedAt: now,
      });
      tx.set(doc(firestore, 'transactions', txId), stripUndefined(payTx as unknown as Record<string, unknown>));

      return { user, payTx, debtAfter };
    });

    const batch = writeBatch(firestore);
    const notifId = makeId('notif');
    batch.set(doc(firestore, 'notifications', notifId), {
      id: notifId,
      userId: result.user.id,
      targetRole: result.user.role,
      type: 'PAYMENT_RECORDED',
      title: `تم تسجيل دفعة سداد (${cleanAmount.toLocaleString()} ريال)`,
      message: `أصبحت مديونيتك الحالية ${result.debtAfter.toLocaleString()} ريال، والرصيد المتاح لك ${Math.max(
        0,
        result.user.creditLimit - result.debtAfter
      ).toLocaleString()} ريال.`,
      isRead: false,
      createdAt: now,
    } satisfies AppNotification);

    const logId = makeId('log');
    batch.set(doc(firestore, 'auditLogs', logId), {
      id: logId,
      actorId: input.admin.id,
      actorName: input.admin.fullName,
      actorRole: 'ADMIN',
      action: 'PAYMENT_RECORDED',
      targetType: 'TRANSACTION',
      targetId: txId,
      previousValue: String(result.payTx.debtBefore),
      newValue: String(result.payTx.debtAfter),
      details: `تسديد ${cleanAmount.toLocaleString()} ريال لحساب ${result.user.fullName}.`,
      createdAt: now,
    } satisfies AuditLog);

    await batch.commit();
    return { ok: true, transaction: result.payTx };
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('APP:')) {
      return { ok: false, error: err.message.replace(/^APP:/, '') };
    }
    handleFirestoreError(err, OperationType.WRITE, `users/${input.targetUserId}`);
  }
}

export async function updateCreditLimit(input: {
  admin: User;
  targetUserId: string;
  newLimit: number;
  reason?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const cleanLimit = Math.max(0, Math.round(input.newLimit));
  const now = new Date().toISOString();
  const userRef = doc(firestore, 'users', input.targetUserId);

  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) return { ok: false, error: 'الحساب غير موجود.' };
    const user = snap.data() as User;

    const batch = writeBatch(firestore);
    batch.update(userRef, {
      creditLimit: cleanLimit,
      updatedAt: now,
    });

    const txId = makeId('tx');
    const txDoc: Transaction = {
      id: txId,
      userId: user.id,
      userName: user.fullName,
      userRole: user.role,
      type: 'CREDIT_LIMIT_CHANGE',
      amount: cleanLimit,
      description:
        input.reason?.trim() ||
        `تعديل السقف الائتماني من ${user.creditLimit.toLocaleString()} إلى ${cleanLimit.toLocaleString()} ريال`,
      debtBefore: user.outstandingDebt,
      debtAfter: user.outstandingDebt,
      creditLimitBefore: user.creditLimit,
      creditLimitAfter: cleanLimit,
      createdBy: input.admin.id,
      createdAt: now,
    };
    batch.set(doc(firestore, 'transactions', txId), stripUndefined(txDoc as unknown as Record<string, unknown>));

    const logId = makeId('log');
    batch.set(doc(firestore, 'auditLogs', logId), {
      id: logId,
      actorId: input.admin.id,
      actorName: input.admin.fullName,
      actorRole: 'ADMIN',
      action: 'CREDIT_LIMIT_UPDATED',
      targetType: 'USER',
      targetId: user.id,
      previousValue: String(user.creditLimit),
      newValue: String(cleanLimit),
      details: `تعديل سقف ${user.fullName} إلى ${cleanLimit.toLocaleString()} ريال.`,
      createdAt: now,
    } satisfies AuditLog);

    await batch.commit();
    return { ok: true };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${input.targetUserId}`);
  }
}

export async function toggleUserSuspension(input: {
  admin: User;
  targetUserId: string;
  suspend: boolean;
  reason?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const now = new Date().toISOString();
  const userRef = doc(firestore, 'users', input.targetUserId);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) return { ok: false, error: 'الحساب غير موجود.' };
    const user = snap.data() as User;

    const nextStatus = input.suspend ? 'SUSPENDED' : 'ACTIVE';
    const batch = writeBatch(firestore);
    batch.update(userRef, {
      status: nextStatus,
      suspendedReason: input.suspend ? input.reason?.trim() || 'تم إيقاف الحساب من الإدارة' : '',
      updatedAt: now,
    });

    const notifId = makeId('notif');
    batch.set(doc(firestore, 'notifications', notifId), {
      id: notifId,
      userId: user.id,
      targetRole: user.role,
      type: input.suspend ? 'ACCOUNT_SUSPENDED' : 'ACCOUNT_APPROVED',
      title: input.suspend ? 'تم إيقاف حسابك مؤقتاً' : 'تمت إعادة تفعيل حسابك',
      message: input.suspend
        ? `تم إيقاف إمكانية الشراء لحسابك. السبب: ${input.reason?.trim() || 'مراجعة إدارية'}.`
        : 'تمت إعادة تفعيل حسابك ويمكنك متابعة شراء الكروت الآن.',
      isRead: false,
      createdAt: now,
    } satisfies AppNotification);

    const logId = makeId('log');
    batch.set(doc(firestore, 'auditLogs', logId), {
      id: logId,
      actorId: input.admin.id,
      actorName: input.admin.fullName,
      actorRole: 'ADMIN',
      action: input.suspend ? 'USER_SUSPENDED' : 'USER_REACTIVATED',
      targetType: 'USER',
      targetId: user.id,
      previousValue: user.status,
      newValue: nextStatus,
      details: input.suspend
        ? `إيقاف حساب ${user.fullName}: ${input.reason || '—'}`
        : `إعادة تفعيل حساب ${user.fullName}.`,
      createdAt: now,
    } satisfies AuditLog);

    await batch.commit();
    return { ok: true };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${input.targetUserId}`);
  }
}

export async function updateSelfProfile(input: {
  userId: string;
  fullName: string;
  phone: string;
  neighborhood: string;
}): Promise<{ ok: boolean; error?: string }> {
  const now = new Date().toISOString();
  const userRef = doc(firestore, 'users', input.userId);
  try {
    await updateDoc(userRef, {
      fullName: input.fullName.trim(),
      phone: input.phone.trim(),
      neighborhood: input.neighborhood.trim(),
      updatedAt: now,
    });
    return { ok: true };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${input.userId}`);
  }
}

export async function updateUserProfile(input: {
  admin: User;
  targetUserId: string;
  fullName: string;
  phone: string;
  neighborhood: string;
  notes?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const now = new Date().toISOString();
  const userRef = doc(firestore, 'users', input.targetUserId);
  try {
    await updateDoc(userRef, {
      fullName: input.fullName.trim(),
      phone: input.phone.trim(),
      neighborhood: input.neighborhood.trim(),
      notes: input.notes?.trim() || '',
      updatedAt: now,
    });
    return { ok: true };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${input.targetUserId}`);
  }
}

export async function syncStockSummaryCounts(): Promise<StockSummary> {
  const now = new Date().toISOString();
  try {
    const snap = await getDocs(
      query(collection(firestore, 'vouchers'), where('status', '==', 'AVAILABLE'), limit(5000))
    );
    const counts: StockSummary = {
      id: 'counts',
      c100: 0,
      c200: 0,
      c300: 0,
      c500: 0,
      c1000: 0,
      updatedAt: now,
    };
    for (const d of snap.docs) {
      const v = d.data() as Voucher;
      if (v.category === 100) counts.c100++;
      else if (v.category === 200) counts.c200++;
      else if (v.category === 300) counts.c300++;
      else if (v.category === 500) counts.c500++;
      else if (v.category === 1000) counts.c1000++;
    }
    await setDoc(doc(firestore, 'stockSummary', 'counts'), counts);
    return counts;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'stockSummary/counts');
  }
}

export async function updateVoucherStatus(input: {
  admin: User;
  voucherId: string;
  newStatus: VoucherStatus;
}): Promise<{ ok: boolean; error?: string }> {
  const now = new Date().toISOString();
  try {
    const vRef = doc(firestore, 'vouchers', input.voucherId);
    const snap = await getDoc(vRef);
    if (!snap.exists()) return { ok: false, error: 'الكرت غير موجود.' };
    const prev = snap.data() as Voucher;

    await updateDoc(vRef, {
      status: input.newStatus,
      updatedAt: now,
    });

    const logId = makeId('log');
    await setDoc(doc(firestore, 'auditLogs', logId), {
      id: logId,
      actorId: input.admin.id,
      actorName: input.admin.fullName,
      actorRole: 'ADMIN',
      action: 'VOUCHER_STATUS_CHANGED',
      targetType: 'VOUCHER',
      targetId: input.voucherId,
      previousValue: prev.status,
      newValue: input.newStatus,
      details: `تغيير حالة الكرت ${prev.username} من ${prev.status} إلى ${input.newStatus}.`,
      createdAt: now,
    } satisfies AuditLog);

    if (prev.status === 'AVAILABLE' || input.newStatus === 'AVAILABLE') {
      await syncStockSummaryCounts();
    }

    return { ok: true };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `vouchers/${input.voucherId}`);
  }
}

export interface ParsedVoucherCandidate {
  username: string;
  password: string;
  profile: string;
  category: VoucherCategory | null;
  status: 'VALID' | 'DUPLICATE' | 'INVALID' | 'UNCLASSIFIED';
  reason?: string;
}

export function resolveCategoryFromProfile(
  profileRaw: string,
  mappings: ProfileMapping[]
): VoucherCategory | null {
  const normalized = profileRaw.trim().toUpperCase();
  if (!normalized) return null;

  const exact = mappings.find((m) => m.profileName.trim().toUpperCase() === normalized);
  if (exact) return exact.category;

  if (normalized.includes('1000') || normalized.includes('1K')) return 1000;
  if (normalized.includes('500')) return 500;
  if (normalized.includes('300')) return 300;
  if (normalized.includes('200')) return 200;
  if (normalized.includes('100')) return 100;
  return null;
}

export async function importVouchersBatch(input: {
  admin: User;
  fileName: string;
  rows: ParsedVoucherCandidate[];
}): Promise<{ ok: boolean; batch?: VoucherBatch; error?: string }> {
  const now = new Date().toISOString();
  const batchId = makeId('batch');
  const validRows = input.rows.filter((r) => r.status === 'VALID' && r.category !== null);

  if (validRows.length === 0) {
    return { ok: false, error: 'لا توجد كروت صالحة للاستيراد في هذا الملف.' };
  }

  try {
    // Chunk writes to respect Firestore 500-op writeBatch limit
    const chunkSize = 400;
    for (let i = 0; i < validRows.length; i += chunkSize) {
      const slice = validRows.slice(i, i + chunkSize);
      const wb = writeBatch(firestore);
      for (const row of slice) {
        const vId = makeId('vch');
        const category = row.category as VoucherCategory;
        const voucher: Voucher = {
          id: vId,
          username: row.username.trim(),
          password: row.password?.trim() || '',
          category,
          price: category,
          profile: row.profile.trim() || `CARD${category}`,
          batchId,
          status: 'AVAILABLE',
          createdAt: now,
          updatedAt: now,
        };
        wb.set(doc(firestore, 'vouchers', vId), voucher);
      }
      await wb.commit();
    }

    const batchDoc: VoucherBatch = {
      id: batchId,
      fileName: input.fileName.slice(0, 180) || 'vouchers.csv',
      totalRecords: input.rows.length,
      importedRecords: validRows.length,
      duplicateRecords: input.rows.filter((r) => r.status === 'DUPLICATE').length,
      invalidRecords: input.rows.filter((r) => r.status === 'INVALID').length,
      unclassifiedRecords: input.rows.filter((r) => r.status === 'UNCLASSIFIED').length,
      importedAt: now,
      importedBy: input.admin.fullName,
    };
    await setDoc(doc(firestore, 'voucherBatches', batchId), batchDoc);

    const logId = makeId('log');
    await setDoc(doc(firestore, 'auditLogs', logId), {
      id: logId,
      actorId: input.admin.id,
      actorName: input.admin.fullName,
      actorRole: 'ADMIN',
      action: 'VOUCHERS_IMPORTED',
      targetType: 'BATCH',
      targetId: batchId,
      details: `استيراد ${validRows.length} كرت جديد من ملف ${batchDoc.fileName}.`,
      createdAt: now,
    } satisfies AuditLog);

    await syncStockSummaryCounts();
    return { ok: true, batch: batchDoc };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'vouchers');
  }
}

export async function updateSystemSettings(input: {
  admin: User;
  settings: SystemSettings;
}): Promise<{ ok: boolean }> {
  const now = new Date().toISOString();
  try {
    const clean: SystemSettings = {
      ...input.settings,
      id: 'default',
      defaultDistributorCreditLimit: Math.max(0, Math.round(input.settings.defaultDistributorCreditLimit)),
      defaultCustomerCreditLimit: Math.max(0, Math.round(input.settings.defaultCustomerCreditLimit)),
      creditWarningThresholdPercent: Math.min(99, Math.max(50, Math.round(input.settings.creditWarningThresholdPercent))),
      lowStockThreshold: Math.max(0, Math.round(input.settings.lowStockThreshold)),
    };
    await setDoc(doc(firestore, 'settings', 'default'), clean);

    const logId = makeId('log');
    await setDoc(doc(firestore, 'auditLogs', logId), {
      id: logId,
      actorId: input.admin.id,
      actorName: input.admin.fullName,
      actorRole: 'ADMIN',
      action: 'SETTINGS_UPDATED',
      targetType: 'SETTINGS',
      targetId: 'default',
      details: 'تحديث إعدادات النظام والبيع الآلي والتنبيهات.',
      createdAt: now,
    } satisfies AuditLog);

    return { ok: true };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'settings/default');
  }
}

export async function addProfileMapping(profileName: string, category: VoucherCategory): Promise<void> {
  const id = makeId('pmap');
  try {
    await setDoc(doc(firestore, 'profileMappings', id), {
      id,
      profileName: profileName.trim(),
      category,
    } satisfies ProfileMapping);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `profileMappings/${id}`);
  }
}

export async function deleteProfileMapping(id: string): Promise<void> {
  try {
    await deleteDoc(doc(firestore, 'profileMappings', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `profileMappings/${id}`);
  }
}

export async function markNotificationRead(id: string): Promise<void> {
  try {
    await updateDoc(doc(firestore, 'notifications', id), { isRead: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${id}`);
  }
}

export async function markAllNotificationsRead(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  try {
    const wb = writeBatch(firestore);
    for (const id of ids.slice(0, 100)) {
      wb.update(doc(firestore, 'notifications', id), { isRead: true });
    }
    await wb.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'notifications');
  }
}

/**
 * Explicit Admin-only action to initialize settings, 5 MikroTik profile mappings,
 * and 10 starter 12-digit passwordless vouchers (2 per category) for quick testing.
 * NEVER called automatically on mount or empty snapshot.
 */
export async function seedStarterCloudData(admin: User): Promise<{ ok: boolean; count: number }> {
  const now = new Date().toISOString();
  const batchId = makeId('starter_batch');
  try {
    const wb = writeBatch(firestore);

    wb.set(doc(firestore, 'settings', 'default'), DEFAULT_SYSTEM_SETTINGS);

    const starterMappings: Array<{ id: string; profileName: string; category: VoucherCategory }> = [
      { id: 'pmap_card100', profileName: 'CARD100', category: 100 },
      { id: 'pmap_card200', profileName: 'CARD200', category: 200 },
      { id: 'pmap_card300', profileName: 'CARD300', category: 300 },
      { id: 'pmap_card500', profileName: 'CARD500', category: 500 },
      { id: 'pmap_card1000', profileName: 'CARD1000', category: 1000 },
    ];
    for (const m of starterMappings) {
      wb.set(doc(firestore, 'profileMappings', m.id), m);
    }

    let created = 0;
    for (const cat of VOUCHER_CATEGORIES) {
      for (let i = 0; i < 2; i++) {
        const vId = makeId(`vch_${cat.category}`);
        const voucher: Voucher = {
          id: vId,
          username: generate12DigitCardCode(),
          password: '',
          category: cat.category,
          price: cat.price,
          profile: cat.profile,
          batchId,
          status: 'AVAILABLE',
          createdAt: now,
          updatedAt: now,
        };
        wb.set(doc(firestore, 'vouchers', vId), voucher);
        created++;
      }
    }

    wb.set(doc(firestore, 'voucherBatches', batchId), {
      id: batchId,
      fileName: 'starter_cloud_vouchers.csv',
      totalRecords: created,
      importedRecords: created,
      duplicateRecords: 0,
      invalidRecords: 0,
      unclassifiedRecords: 0,
      importedAt: now,
      importedBy: admin.fullName,
    } satisfies VoucherBatch);

    const logId = makeId('log');
    wb.set(doc(firestore, 'auditLogs', logId), {
      id: logId,
      actorId: admin.id,
      actorName: admin.fullName,
      actorRole: 'ADMIN',
      action: 'STARTER_DATA_SEEDED',
      targetType: 'BATCH',
      targetId: batchId,
      details: `تهيئة ${created} كروت تجريبية (فئتين لكل باقة) وربط بروفايلات المايكروتك.`,
      createdAt: now,
    } satisfies AuditLog);

    await wb.commit();
    await syncStockSummaryCounts();
    return { ok: true, count: created };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'vouchers');
  }
}
