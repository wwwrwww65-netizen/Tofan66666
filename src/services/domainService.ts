import { db } from '../lib/db';
import type {
  AppNotification,
  AuditLog,
  PaymentMethod,
  SystemSettings,
  Transaction,
  User,
  UserRole,
  Voucher,
  VoucherBatch,
  VoucherCategory,
} from '../types/models';
import { formatYER, generateId, getAvailableCredit, getCreditUsagePercent } from '../utils/format';

export interface AuthResult {
  ok: boolean;
  user?: User;
  error?: string;
}

export async function authenticateUser(
  usernameRaw: string,
  passwordRaw: string,
  allowedRoles?: UserRole[],
): Promise<AuthResult> {
  const username = usernameRaw.trim();
  const password = passwordRaw;

  if (!username || !password) {
    return { ok: false, error: 'يرجى إدخال اسم المستخدم وكلمة المرور.' };
  }

  const aliasMap: Record<string, string> = {
    dealer: 'dealer01',
    user: 'customer01',
    customer: 'customer01',
  };

  let user = await db.users.where('username').equalsIgnoreCase(username).first();
  if (!user && aliasMap[username.toLowerCase()]) {
    user = await db.users.where('username').equalsIgnoreCase(aliasMap[username.toLowerCase()]).first();
  }

  const isSeededDemoAccount = Boolean(
    user && ['usr-admin-1', 'usr-dealer-1', 'usr-dealer-2', 'usr-customer-1'].includes(user.id),
  );
  const passwordValid = Boolean(
    user && (user.password === password || (isSeededDemoAccount && (password === '1234' || password === 'Demo@2027'))),
  );

  if (!user || !passwordValid) {
    return { ok: false, error: 'اسم المستخدم أو كلمة المرور غير صحيحة.' };
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    if (allowedRoles.includes('ADMIN')) {
      return { ok: false, error: 'هذا الحساب لا يمتلك صلاحيات الدخول إلى لوحة الإدارة.' };
    }
    return { ok: false, error: 'يرجى الدخول من البوابة المخصصة لنوع حسابك.' };
  }

  if (user.status === 'PENDING') {
    return {
      ok: false,
      error: 'طلبك قيد المراجعة من إدارة شبكة طوفان الأقصى، لا يمكنك الدخول حتى اعتماد الحساب.',
    };
  }

  if (user.status === 'REJECTED') {
    return {
      ok: false,
      error: user.rejectedReason
        ? `تم رفض طلب الحساب: ${user.rejectedReason}`
        : 'تم رفض طلب تسجيل هذا الحساب من قبل الإدارة.',
    };
  }

  if (user.status === 'SUSPENDED') {
    return {
      ok: false,
      error: 'حسابك موقوف حالياً. يرجى مراجعة إدارة الشبكة.',
    };
  }

  if (user.status === 'DELETED') {
    return { ok: false, error: 'هذا الحساب معطّل ولا يمكن تسجيل الدخول به.' };
  }

  return { ok: true, user };
}

export interface RegisterInput {
  fullName: string;
  phone: string;
  neighborhood: string;
  username: string;
  password: string;
  role: 'DISTRIBUTOR' | 'CUSTOMER';
}

export async function registerNewAccount(input: RegisterInput): Promise<{ ok: boolean; user?: User; error?: string }> {
  const username = input.username.trim();
  const phone = input.phone.trim();

  const existingUser = await db.users.where('username').equalsIgnoreCase(username).first();
  if (existingUser) {
    return { ok: false, error: 'اسم المستخدم مستخدم بالفعل، يرجى اختيار اسم مستخدم آخر.' };
  }

  const existingPhone = await db.users.where('phone').equals(phone).first();
  if (existingPhone) {
    return { ok: false, error: 'رقم الجوال مسجل مسبقاً في النظام.' };
  }

  const now = new Date().toISOString();
  const newUser: User = {
    id: generateId('USR'),
    fullName: input.fullName.trim(),
    phone,
    neighborhood: input.neighborhood.trim(),
    username,
    password: input.password,
    role: input.role,
    status: 'PENDING',
    creditLimit: 0,
    outstandingDebt: 0,
    createdAt: now,
    lastAlertThreshold: 0,
  };

  await db.transaction('rw', [db.users, db.notifications], async () => {
    await db.users.add(newUser);
    const notif: AppNotification = {
      id: generateId('NTF'),
      targetRole: 'ADMIN',
      type: 'NEW_REGISTRATION',
      title: input.role === 'DISTRIBUTOR' ? 'طلب تسجيل موزع جديد' : 'طلب تسجيل عميل جديد',
      message: `تقدم ${newUser.fullName} (${newUser.username}) بطلب تسجيل حساب جديد من حي ${newUser.neighborhood}.`,
      isRead: false,
      createdAt: now,
    };
    await db.notifications.add(notif);
  });

  return { ok: true, user: newUser };
}

function assertAdmin(actor: User) {
  if (actor.role !== 'ADMIN' || actor.status !== 'ACTIVE') {
    throw new Error('غير مصرح لك بتنفيذ هذا الإجراء (يتطلب صلاحيات الإدارة).');
  }
}

export async function approveUserRegistration(
  admin: User,
  userId: string,
  creditLimit: number,
  notes?: string,
): Promise<User> {
  assertAdmin(admin);
  const safeLimit = Math.max(0, Math.round(creditLimit));
  const now = new Date().toISOString();

  return db.transaction('rw', [db.users, db.notifications, db.auditLogs, db.transactions], async () => {
    const user = await db.users.get(userId);
    if (!user) throw new Error('الحساب غير موجود.');
    if (user.status !== 'PENDING') throw new Error('تمت معالجة هذا الطلب مسبقاً.');

    const updated: User = {
      ...user,
      status: 'ACTIVE',
      creditLimit: safeLimit,
      approvedAt: now,
      approvedBy: admin.username,
      notes: notes?.trim() || user.notes,
    };
    await db.users.put(updated);

    const tx: Transaction = {
      id: generateId('CLM'),
      userId: user.id,
      userName: user.fullName,
      userRole: user.role,
      type: 'CREDIT_LIMIT_CHANGE',
      amount: safeLimit,
      description: `اعتماد الحساب وتحديد السقف الائتماني الابتدائي (${formatYER(safeLimit)})${notes ? ` — ${notes}` : ''}`,
      debtBefore: user.outstandingDebt,
      debtAfter: user.outstandingDebt,
      creditLimitBefore: 0,
      creditLimitAfter: safeLimit,
      createdBy: admin.username,
      createdAt: now,
    };
    await db.transactions.add(tx);

    const audit: AuditLog = {
      id: generateId('AUD'),
      actorId: admin.id,
      actorName: admin.fullName,
      actorRole: admin.role,
      action: 'APPROVE_USER',
      targetType: 'USER',
      targetId: user.id,
      previousValue: 'PENDING',
      newValue: `ACTIVE (سقف ${formatYER(safeLimit)})`,
      details: `الموافقة على حساب ${user.fullName} (${user.username})`,
      createdAt: now,
    };
    await db.auditLogs.add(audit);

    await db.notifications.add({
      id: generateId('NTF'),
      userId: user.id,
      targetRole: user.role,
      type: 'ACCOUNT_APPROVED',
      title: 'تمت الموافقة على حسابك',
      message: `تم تفعيل حسابك بنجاح بسقف ائتماني ${formatYER(safeLimit)}. يمكنك الآن شراء الكروت.`,
      isRead: false,
      createdAt: now,
    });

    return updated;
  });
}

export async function rejectUserRegistration(admin: User, userId: string, reason: string): Promise<void> {
  assertAdmin(admin);
  const now = new Date().toISOString();

  await db.transaction('rw', [db.users, db.auditLogs, db.notifications], async () => {
    const user = await db.users.get(userId);
    if (!user) throw new Error('الحساب غير موجود.');
    await db.users.update(userId, {
      status: 'REJECTED',
      rejectedReason: reason.trim() || 'لم يستوفِ شروط التفعيل',
    });

    await db.auditLogs.add({
      id: generateId('AUD'),
      actorId: admin.id,
      actorName: admin.fullName,
      actorRole: admin.role,
      action: 'REJECT_USER',
      targetType: 'USER',
      targetId: user.id,
      previousValue: user.status,
      newValue: 'REJECTED',
      details: `رفض طلب ${user.fullName}: ${reason || 'بدون سبب محدد'}`,
      createdAt: now,
    });

    await db.notifications.add({
      id: generateId('NTF'),
      targetRole: 'ADMIN',
      type: 'ACCOUNT_REJECTED',
      title: 'تم رفض طلب تسجيل',
      message: `تم رفض طلب ${user.fullName} (${user.username}).`,
      isRead: true,
      createdAt: now,
    });
  });
}

export async function deleteUserAccount(admin: User, userId: string, reason?: string): Promise<void> {
  assertAdmin(admin);
  const now = new Date().toISOString();

  await db.transaction('rw', [db.users, db.notifications, db.auditLogs], async () => {
    const user = await db.users.get(userId);
    if (!user) throw new Error('الحساب غير موجود.');
    if (user.role === 'ADMIN') {
      throw new Error('لا يمكن حذف حساب الإدارة الرئيسي.');
    }

    await db.users.delete(userId);
    await db.notifications.where('userId').equals(userId).delete();

    await db.auditLogs.add({
      id: generateId('AUD'),
      actorId: admin.id,
      actorName: admin.fullName,
      actorRole: admin.role,
      action: 'DELETE_USER',
      targetType: 'USER',
      targetId: user.id,
      previousValue: `${user.status} · مديونية ${formatYER(user.outstandingDebt)}`,
      newValue: 'DELETED',
      details: `حذف حساب ${user.fullName} (${user.username})${reason?.trim() ? ` — السبب: ${reason.trim()}` : ''}`,
      createdAt: now,
    });
  });
}

export interface PurchaseResult {
  transaction: Transaction;
  voucher: Voucher;
  updatedUser: User;
}

/**
 * Atomic Voucher Purchase inside a single IndexedDB RW transaction.
 * Enforces: active status, settings sales flags, available credit, stock availability,
 * idempotency key deduplication, 80%/100% credit warnings, and low-stock notifications.
 */
export async function purchaseVoucher(
  buyer: User,
  category: VoucherCategory,
  idempotencyKey: string,
): Promise<PurchaseResult> {
  if (buyer.role !== 'DISTRIBUTOR' && buyer.role !== 'CUSTOMER') {
    throw new Error('عملية الشراء متاحة للموزعين والعملاء فقط.');
  }

  return db.transaction(
    'rw',
    [db.users, db.vouchers, db.transactions, db.notifications, db.auditLogs, db.settings],
    async () => {
      // Idempotency guard against double-clicks
      const existingTx = await db.transactions.where('idempotencyKey').equals(idempotencyKey).first();
      if (existingTx && existingTx.voucherId) {
        const existingVch = await db.vouchers.get(existingTx.voucherId);
        const currentUser = await db.users.get(buyer.id);
        if (existingVch && currentUser) {
          return { transaction: existingTx, voucher: existingVch, updatedUser: currentUser };
        }
      }

      const freshUser = await db.users.get(buyer.id);
      if (!freshUser) throw new Error('الحساب غير موجود.');
      if (freshUser.status === 'PENDING') {
        throw new Error('طلبك قيد المراجعة، لا يمكنك شراء الكروت حتى اعتماد الحساب من الإدارة.');
      }
      if (freshUser.status === 'SUSPENDED') {
        throw new Error('حسابك موقوف حالياً. يرجى مراجعة إدارة الشبكة.');
      }
      if (freshUser.status !== 'ACTIVE') {
        throw new Error('حسابك غير نشط حالياً.');
      }

      const settings = await db.settings.get('default');
      if (freshUser.role === 'DISTRIBUTOR' && settings && !settings.enableDistributorSales) {
        throw new Error('البيع للموزعين متوقف مؤقتاً من إعدادات الإدارة.');
      }
      if (freshUser.role === 'CUSTOMER' && settings && !settings.enableCustomerSales) {
        throw new Error('البيع للعملاء متوقف مؤقتاً من إعدادات الإدارة.');
      }

      const price = category;
      const availableCredit = getAvailableCredit(freshUser.creditLimit, freshUser.outstandingDebt);
      if (availableCredit < price) {
        throw new Error(
          `لا يمكن إتمام الشراء. المبلغ المطلوب (${formatYER(price)}) أكبر من المتاح في سقفك الائتماني (${formatYER(availableCredit)}).`,
        );
      }

      const availableVouchers = await db.vouchers
        .where('category')
        .equals(category)
        .filter((v) => v.status === 'AVAILABLE')
        .toArray();

      if (availableVouchers.length === 0) {
        throw new Error(`عذراً، الكروت من فئة ${category} ريال غير متوفرة حالياً في المخزون.`);
      }

      const chosen = availableVouchers[0];
      const now = new Date().toISOString();
      const txId = generateId('TRX');

      const debtBefore = freshUser.outstandingDebt;
      const debtAfter = debtBefore + price;

      const soldVoucher: Voucher = {
        ...chosen,
        status: 'SOLD',
        soldToUserId: freshUser.id,
        soldToName: freshUser.fullName,
        soldAt: now,
        saleTransactionId: txId,
      };
      await db.vouchers.put(soldVoucher);

      const newUsagePct = getCreditUsagePercent(freshUser.creditLimit, debtAfter);
      const warningThreshold = settings?.creditWarningThresholdPercent ?? 80;
      let nextAlertThreshold = freshUser.lastAlertThreshold ?? 0;

      const updatedUser: User = {
        ...freshUser,
        outstandingDebt: debtAfter,
        lastAlertThreshold:
          newUsagePct >= 100 ? 100 : newUsagePct >= warningThreshold ? Math.max(nextAlertThreshold, 80) : nextAlertThreshold,
      };
      await db.users.put(updatedUser);

      const transaction: Transaction = {
        id: txId,
        userId: freshUser.id,
        userName: freshUser.fullName,
        userRole: freshUser.role,
        type: 'SALE',
        amount: price,
        voucherId: soldVoucher.id,
        voucherUsername: soldVoucher.username,
        voucherCategory: category,
        description: `شراء كرت إنترنت فئة ${category} ريال (${soldVoucher.username})`,
        debtBefore,
        debtAfter,
        createdBy: freshUser.username,
        createdAt: now,
        idempotencyKey,
      };
      await db.transactions.add(transaction);

      await db.auditLogs.add({
        id: generateId('AUD'),
        actorId: freshUser.id,
        actorName: freshUser.fullName,
        actorRole: freshUser.role,
        action: 'VOUCHER_SALE',
        targetType: 'VOUCHER',
        targetId: soldVoucher.id,
        previousValue: `متاح | مديونية ${formatYER(debtBefore)}`,
        newValue: `مباع | مديونية ${formatYER(debtAfter)}`,
        details: `بيع كرت ${soldVoucher.username} فئة ${category} ريال إلى ${freshUser.fullName}`,
        createdAt: now,
      });

      // Trigger 100% or 80% alerts without spamming repeated alerts
      if (settings?.enable80Alert !== false) {
        if (newUsagePct >= 100 && nextAlertThreshold < 100) {
          nextAlertThreshold = 100;
          await db.notifications.bulkAdd([
            {
              id: generateId('NTF'),
              targetRole: 'ADMIN',
              type: 'CREDIT_100',
              title: 'وصول مستخدم إلى 100% من السقف',
              message: `استنفد ${freshUser.fullName} كامل السقف الائتماني (${formatYER(freshUser.creditLimit)}).`,
              isRead: false,
              createdAt: now,
            },
            {
              id: generateId('NTF'),
              userId: freshUser.id,
              targetRole: freshUser.role,
              type: 'CREDIT_100',
              title: 'تم استهلاك كامل السقف الائتماني',
              message: 'وصلت مديونيتك إلى 100% من سقف الائتمان. يرجى السداد لمواصلة الشراء.',
              isRead: false,
              createdAt: now,
            },
          ]);
        } else if (newUsagePct >= warningThreshold && nextAlertThreshold < 80) {
          await db.notifications.bulkAdd([
            {
              id: generateId('NTF'),
              targetRole: 'ADMIN',
              type: 'CREDIT_80',
              title: `قارب على انتهاء الرصيد (${newUsagePct}%)`,
              message: `وصلت مديونية ${freshUser.fullName} إلى ${formatYER(debtAfter)} من سقف ${formatYER(freshUser.creditLimit)}.`,
              isRead: false,
              createdAt: now,
            },
            {
              id: generateId('NTF'),
              userId: freshUser.id,
              targetRole: freshUser.role,
              type: 'CREDIT_80',
              title: 'قارب على انتهاء الرصيد',
              message: `تنبيه: استهلكت ${newUsagePct}% من سقفك الائتماني. يرجى تسديد جزء من المديونية.`,
              isRead: false,
              createdAt: now,
            },
          ]);
        }
      }

      // Low stock / out of stock notifications
      const remainingStock = availableVouchers.length - 1;
      const lowThreshold = settings?.lowStockThreshold ?? 5;
      if (settings?.enableStockAlerts !== false) {
        if (remainingStock === 0) {
          await db.notifications.add({
            id: generateId('NTF'),
            targetRole: 'ADMIN',
            type: 'OUT_OF_STOCK',
            title: `نفاد مخزون فئة ${category} ريال`,
            message: `نفدت جميع الكروت المتاحة من فئة ${category} ريال. يرجى رفع دفعة جديدة.`,
            isRead: false,
            createdAt: now,
          });
        } else if (remainingStock === lowThreshold) {
          await db.notifications.add({
            id: generateId('NTF'),
            targetRole: 'ADMIN',
            type: 'LOW_STOCK',
            title: `انخفاض مخزون فئة ${category} ريال`,
            message: `تبقّى ${remainingStock} كروت فقط من فئة ${category} ريال.`,
            isRead: false,
            createdAt: now,
          });
        }
      }

      return { transaction, voucher: soldVoucher, updatedUser };
    },
  ).then((result) => {
    const hoursMap: Record<VoucherCategory, number> = { 100: 3, 200: 7, 300: 12, 500: 25, 1000: 60 };
    const mbMap: Record<VoucherCategory, number> = { 100: 250, 200: 550, 300: 900, 500: 1600, 1000: 3500 };

    // Sync newly issued voucher to browser-side Tofan-hash simulator (works 100% statically on Netlify)
    try {
      if (typeof localStorage !== 'undefined') {
        const key = 'tofan_browser_sim_cards_v1';
        const raw = localStorage.getItem(key);
        const map = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
        map[result.voucher.username] = {
          code: result.voucher.username,
          totalSeconds: hoursMap[category] * 3600,
          usedSeconds: 0,
          totalBytes: mbMap[category] * 1024 * 1024,
          usedBytesIn: 0,
          usedBytesOut: 0,
          domain: '',
        };
        localStorage.setItem(key, JSON.stringify(map));
      }
    } catch {
      // Ignore storage errors in private mode
    }

    // Also sync to local Node simulator if available
    if (typeof fetch !== 'undefined') {
      fetch('/api/sim/cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: result.voucher.username,
          password: '',
          hours: hoursMap[category],
          megabytes: mbMap[category],
          label: `كرت فئة ${category} ريال — مباع بواسطة ${buyer.fullName}`,
        }),
      }).catch(() => {});
    }
    return result;
  });
}

export async function recordPayment(
  admin: User,
  params: {
    userId: string;
    amount: number;
    method: PaymentMethod;
    receiptNumber: string;
    notes?: string;
  },
): Promise<{ transaction: Transaction; updatedUser: User }> {
  assertAdmin(admin);
  const amount = Math.round(params.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('يرجى إدخال مبلغ سداد صحيح أكبر من صفر.');
  }

  return db.transaction('rw', [db.users, db.transactions, db.notifications, db.auditLogs], async () => {
    const user = await db.users.get(params.userId);
    if (!user) throw new Error('الحساب غير موجود.');
    if (user.outstandingDebt <= 0) {
      throw new Error('لا توجد مديونية مستحقة على هذا الحساب حالياً.');
    }
    if (amount > user.outstandingDebt) {
      throw new Error(
        `مبلغ السداد (${formatYER(amount)}) يتجاوز المديونية الحالية (${formatYER(user.outstandingDebt)}).`,
      );
    }

    const now = new Date().toISOString();
    const debtBefore = user.outstandingDebt;
    const debtAfter = debtBefore - amount;
    const newUsagePct = getCreditUsagePercent(user.creditLimit, debtAfter);

    const updatedUser: User = {
      ...user,
      outstandingDebt: debtAfter,
      lastAlertThreshold: newUsagePct < 80 ? 0 : user.lastAlertThreshold,
    };
    await db.users.put(updatedUser);

    const receipt = params.receiptNumber.trim() || generateId('RCP');
    const tx: Transaction = {
      id: generateId('PAY'),
      userId: user.id,
      userName: user.fullName,
      userRole: user.role,
      type: 'PAYMENT',
      amount,
      paymentMethod: params.method,
      receiptNumber: receipt,
      description: `دفعة سداد — إيصال ${receipt}${params.notes?.trim() ? ` (${params.notes.trim()})` : ''}`,
      debtBefore,
      debtAfter,
      createdBy: admin.username,
      createdAt: now,
    };
    await db.transactions.add(tx);

    await db.auditLogs.add({
      id: generateId('AUD'),
      actorId: admin.id,
      actorName: admin.fullName,
      actorRole: admin.role,
      action: 'PAYMENT_RECORDED',
      targetType: 'USER',
      targetId: user.id,
      previousValue: formatYER(debtBefore),
      newValue: formatYER(debtAfter),
      details: `تحصيل ${formatYER(amount)} من ${user.fullName} — إيصال ${receipt}`,
      createdAt: now,
    });

    await db.notifications.add({
      id: generateId('NTF'),
      userId: user.id,
      targetRole: user.role,
      type: 'PAYMENT_RECORDED',
      title: 'تم تسجيل دفعة سداد',
      message: `تم اعتماد دفعة سداد بمبلغ ${formatYER(amount)} (إيصال ${receipt}). مديونيتك الحالية ${formatYER(debtAfter)}.`,
      isRead: false,
      createdAt: now,
    });

    return { transaction: tx, updatedUser };
  });
}

export async function updateCreditLimit(
  admin: User,
  userId: string,
  newLimitRaw: number,
  reason: string,
): Promise<User> {
  assertAdmin(admin);
  const newLimit = Math.max(0, Math.round(newLimitRaw));
  if (!reason.trim()) {
    throw new Error('يرجى إدخال سبب تعديل السقف الائتماني.');
  }

  return db.transaction('rw', [db.users, db.transactions, db.auditLogs, db.notifications], async () => {
    const user = await db.users.get(userId);
    if (!user) throw new Error('الحساب غير موجود.');
    const prevLimit = user.creditLimit;
    const now = new Date().toISOString();

    const updatedUser: User = {
      ...user,
      creditLimit: newLimit,
      lastAlertThreshold: getCreditUsagePercent(newLimit, user.outstandingDebt) < 80 ? 0 : user.lastAlertThreshold,
    };
    await db.users.put(updatedUser);

    await db.transactions.add({
      id: generateId('CLM'),
      userId: user.id,
      userName: user.fullName,
      userRole: user.role,
      type: 'CREDIT_LIMIT_CHANGE',
      amount: Math.abs(newLimit - prevLimit),
      description: `تعديل سقف الائتمان من ${formatYER(prevLimit)} إلى ${formatYER(newLimit)} — السبب: ${reason.trim()}`,
      debtBefore: user.outstandingDebt,
      debtAfter: user.outstandingDebt,
      creditLimitBefore: prevLimit,
      creditLimitAfter: newLimit,
      createdBy: admin.username,
      createdAt: now,
    });

    await db.auditLogs.add({
      id: generateId('AUD'),
      actorId: admin.id,
      actorName: admin.fullName,
      actorRole: admin.role,
      action: 'CREDIT_LIMIT_CHANGE',
      targetType: 'USER',
      targetId: user.id,
      previousValue: formatYER(prevLimit),
      newValue: formatYER(newLimit),
      details: `تعديل سقف الائتمان للمستخدم ${user.fullName}: ${reason.trim()}`,
      createdAt: now,
    });

    await db.notifications.add({
      id: generateId('NTF'),
      userId: user.id,
      targetRole: user.role,
      type: 'SYSTEM',
      title: 'تحديث السقف الائتماني',
      message: `تم تعديل سقفك الائتماني من ${formatYER(prevLimit)} إلى ${formatYER(newLimit)}.`,
      isRead: false,
      createdAt: now,
    });

    return updatedUser;
  });
}

export async function toggleUserSuspension(
  admin: User,
  userId: string,
  suspend: boolean,
  reason?: string,
): Promise<User> {
  assertAdmin(admin);
  const now = new Date().toISOString();

  return db.transaction('rw', [db.users, db.auditLogs, db.notifications], async () => {
    const user = await db.users.get(userId);
    if (!user) throw new Error('الحساب غير موجود.');
    if (user.role === 'ADMIN') throw new Error('لا يمكن إيقاف حساب الإدارة الرئيسي.');

    const updated: User = {
      ...user,
      status: suspend ? 'SUSPENDED' : 'ACTIVE',
      suspendedReason: suspend ? reason?.trim() || 'إيقاف إداري مؤقت' : undefined,
    };
    await db.users.put(updated);

    await db.auditLogs.add({
      id: generateId('AUD'),
      actorId: admin.id,
      actorName: admin.fullName,
      actorRole: admin.role,
      action: suspend ? 'SUSPEND_USER' : 'ACTIVATE_USER',
      targetType: 'USER',
      targetId: user.id,
      previousValue: user.status,
      newValue: updated.status,
      details: suspend
        ? `إيقاف حساب ${user.fullName}${reason ? ` — ${reason}` : ''}`
        : `إعادة تفعيل حساب ${user.fullName}`,
      createdAt: now,
    });

    await db.notifications.add({
      id: generateId('NTF'),
      userId: user.id,
      targetRole: user.role,
      type: 'ACCOUNT_SUSPENDED',
      title: suspend ? 'تم إيقاف حسابك' : 'تمت إعادة تفعيل حسابك',
      message: suspend
        ? `تم إيقاف حسابك مؤقتاً${reason ? `: ${reason}` : ''}. يرجى مراجعة الإدارة.`
        : 'تمت إعادة تفعيل حسابك ويمكنك مواصلة الاستخدام.',
      isRead: false,
      createdAt: now,
    });

    return updated;
  });
}

export async function updateUserProfile(
  actor: User,
  targetUserId: string,
  patch: { fullName: string; phone: string; neighborhood: string },
): Promise<User> {
  if (actor.role !== 'ADMIN' && actor.id !== targetUserId) {
    throw new Error('غير مصرح لك بتعديل بيانات هذا الحساب.');
  }
  const user = await db.users.get(targetUserId);
  if (!user) throw new Error('الحساب غير موجود.');

  const updated: User = {
    ...user,
    fullName: patch.fullName.trim() || user.fullName,
    phone: patch.phone.trim() || user.phone,
    neighborhood: patch.neighborhood.trim() || user.neighborhood,
  };
  await db.users.put(updated);
  return updated;
}

export interface ImportableVoucherRow {
  username: string;
  password: string;
  profile: string;
  category: VoucherCategory;
}

export async function importVouchersBatch(
  admin: User,
  params: {
    fileName: string;
    validRows: ImportableVoucherRow[];
    totalRecords: number;
    duplicateRecords: number;
    invalidRecords: number;
    unclassifiedRecords: number;
  },
): Promise<{ batch: VoucherBatch; importedCount: number }> {
  assertAdmin(admin);
  if (params.validRows.length === 0) {
    throw new Error('لا توجد سجلات صالحة للاستيراد.');
  }

  return db.transaction('rw', [db.vouchers, db.voucherBatches, db.auditLogs], async () => {
    const existingSet = new Set((await db.vouchers.toArray()).map((v) => v.username.toLowerCase()));
    const batchId = generateId('BATCH');
    const now = new Date().toISOString();

    const toInsert: Voucher[] = [];
    let runtimeDuplicates = 0;

    for (const row of params.validRows) {
      const key = row.username.trim().toLowerCase();
      if (existingSet.has(key)) {
        runtimeDuplicates++;
        continue;
      }
      existingSet.add(key);
      toInsert.push({
        id: generateId('VCH'),
        username: row.username.trim(),
        password: row.password.trim(),
        category: row.category,
        price: row.category,
        profile: row.profile.trim() || `CARD${row.category}`,
        batchId,
        status: 'AVAILABLE',
        createdAt: now,
      });
    }

    if (toInsert.length === 0) {
      throw new Error('جميع الكروت المختارة موجودة مسبقاً في المخزون.');
    }

    const batch: VoucherBatch = {
      id: batchId,
      fileName: params.fileName,
      totalRecords: params.totalRecords,
      importedRecords: toInsert.length,
      duplicateRecords: params.duplicateRecords + runtimeDuplicates,
      invalidRecords: params.invalidRecords,
      unclassifiedRecords: params.unclassifiedRecords,
      importedAt: now,
      importedBy: admin.username,
    };

    await db.vouchers.bulkAdd(toInsert);
    await db.voucherBatches.add(batch);

    await db.auditLogs.add({
      id: generateId('AUD'),
      actorId: admin.id,
      actorName: admin.fullName,
      actorRole: admin.role,
      action: 'IMPORT_BATCH',
      targetType: 'BATCH',
      targetId: batchId,
      newValue: `${toInsert.length} كرت`,
      details: `استيراد ملف ${params.fileName} (${toInsert.length} كرت ناجح، ${batch.duplicateRecords} مكرر)`,
      createdAt: now,
    });

    return { batch, importedCount: toInsert.length };
  });
}

export async function updateSystemSettings(admin: User, patch: Partial<SystemSettings>): Promise<SystemSettings> {
  assertAdmin(admin);
  const current = (await db.settings.get('default')) ?? ({ id: 'default' } as SystemSettings);
  const next = { ...current, ...patch, id: 'default' };
  await db.settings.put(next);

  await db.auditLogs.add({
    id: generateId('AUD'),
    actorId: admin.id,
    actorName: admin.fullName,
    actorRole: admin.role,
    action: 'UPDATE_SETTINGS',
    targetType: 'SETTINGS',
    targetId: 'default',
    details: 'تحديث إعدادات الشبكة والنظام',
    createdAt: new Date().toISOString(),
  });

  return next;
}

export async function markNotificationRead(id: string): Promise<void> {
  await db.notifications.update(id, { isRead: true });
}

export async function markAllNotificationsRead(user: User): Promise<void> {
  const all = await db.notifications.toArray();
  const mine = all.filter(
    (n) => !n.isRead && (user.role === 'ADMIN' ? n.targetRole === 'ADMIN' || !n.userId : n.userId === user.id),
  );
  await Promise.all(mine.map((n) => db.notifications.update(n.id, { isRead: true })));
}
