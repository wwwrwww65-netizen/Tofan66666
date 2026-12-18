import { db } from '../../lib/db';
import type { Voucher, VoucherCategory, VoucherStatus } from '../../types/models';
import { VOUCHER_CATEGORIES } from '../../types/models';
import { generateId } from '../../utils/format';

/**
 * Production-ready MikroTik RouterOS v6 API Adapter contract.
 * In Production Mode, implementations communicate exclusively through a trusted
 * local Backend service (never exposing RouterOS credentials in the browser).
 */
export interface MikroTikAdapter {
  testConnection(): Promise<boolean>;
  getRouterInfo(): Promise<{
    identity: string;
    boardName: string;
    version: string;
    mode: 'DEMO' | 'PRODUCTION';
    uptime: string;
  }>;
  getVouchers(): Promise<Voucher[]>;
  validateVoucher(
    username: string,
    password: string,
  ): Promise<{
    valid: boolean;
    message: string;
    voucher?: Voucher;
    sessionPreview?: {
      ip: string;
      mac: string;
      profile: string;
      duration: string;
      quota: string;
    };
  }>;
  createUser(data: {
    username: string;
    password: string;
    category: VoucherCategory;
    profile: string;
    batchId: string;
  }): Promise<Voucher>;
  disableUser(username: string): Promise<void>;
}

/**
 * Voucher inventory source abstraction for seamless switch between
 * Demo IndexedDB and Production User Manager / RADIUS backend.
 */
export interface VoucherSourceAdapter {
  listAvailableVouchers(category?: VoucherCategory): Promise<Voucher[]>;
  reserveVoucher(voucherId: string): Promise<Voucher>;
  completeSale(voucherId: string, buyerId: string, buyerName: string, txId: string): Promise<void>;
}

/**
 * Demo Mode implementation simulating MikroTik RB1100AHx4 (RouterOS v6) + User Manager
 * against local IndexedDB state.
 */
export class MockUserManagerAdapter implements MikroTikAdapter, VoucherSourceAdapter {
  async testConnection(): Promise<boolean> {
    return true;
  }

  async getRouterInfo() {
    return {
      identity: 'Tufan-Al-Aqsa-RB1100AHx4 (Demo)',
      boardName: 'RB1100AHx4',
      version: '6.49.13 (Simulated)',
      mode: 'DEMO' as const,
      uptime: '14d 06h 22m',
    };
  }

  async getVouchers(): Promise<Voucher[]> {
    return db.vouchers.toArray();
  }

  async findVoucherByCode(username: string): Promise<Voucher | undefined> {
    return db.vouchers.where('username').equals(username.trim()).first();
  }

  async validateVoucher(username: string, password: string) {
    const cleanUser = username.trim();
    const cleanPass = password.trim();

    if (!cleanUser) {
      return { valid: false, message: 'يرجى إدخال اسم المستخدم للكرت.' };
    }

    const voucher = await this.findVoucherByCode(cleanUser);
    if (!voucher) {
      return {
        valid: true,
        message: `تم تسجيل الدخول بنجاح للكرت (${cleanUser}) — وضع المحاكاة التجريبي.`,
        sessionPreview: {
          ip: '10.5.50.118',
          mac: 'A4:83:E7:2B:91:C4',
          profile: 'Demo-250YER',
          duration: '10 ساعات',
          quota: '650 ميجا',
        },
      };
    }

    if (voucher.status === 'EXPIRED') {
      return { valid: false, message: 'عذراً، انتهت صلاحية هذا الكرت.' };
    }

    if (voucher.status === 'VOID') {
      return { valid: false, message: 'هذا الكرت ملغي ولا يمكن استخدامه.' };
    }

    if (voucher.password && cleanPass && cleanPass !== voucher.password) {
      return {
        valid: false,
        message: 'كلمة المرور غير صحيحة لهذا الكرت.',
      };
    }

    const meta = VOUCHER_CATEGORIES.find((c) => c.category === voucher.category);

    // Mark as REDEEMED on simulated connection
    if (voucher.status === 'SOLD') {
      await db.vouchers.update(voucher.id, { status: 'REDEEMED' });
    }

    return {
      valid: true,
      message: 'تم تسجيل الدخول بنجاح (محاكاة MikroTik User Manager — وضع تجريبي).',
      voucher: { ...voucher, status: 'REDEEMED' as VoucherStatus },
      sessionPreview: {
        ip: '10.5.50.118',
        mac: 'A4:83:E7:2B:91:C4',
        profile: voucher.profile,
        duration: meta?.duration ?? '10 ساعات',
        quota: meta?.quota ?? '650 ميجا',
      },
    };
  }

  async createUser(data: {
    username: string;
    password: string;
    category: VoucherCategory;
    profile: string;
    batchId: string;
  }): Promise<Voucher> {
    const voucher: Voucher = {
      id: generateId('VCH'),
      username: data.username,
      password: data.password,
      category: data.category,
      price: data.category,
      profile: data.profile,
      batchId: data.batchId,
      status: 'AVAILABLE',
      createdAt: new Date().toISOString(),
    };
    await db.vouchers.add(voucher);
    return voucher;
  }

  async disableUser(username: string): Promise<void> {
    const voucher = await this.findVoucherByCode(username);
    if (voucher) {
      await db.vouchers.update(voucher.id, { status: 'VOID' });
    }
  }

  async listAvailableVouchers(category?: VoucherCategory): Promise<Voucher[]> {
    if (category) {
      return db.vouchers
        .where('category')
        .equals(category)
        .filter((v) => v.status === 'AVAILABLE')
        .toArray();
    }
    return db.vouchers.where('status').equals('AVAILABLE').toArray();
  }

  async reserveVoucher(voucherId: string): Promise<Voucher> {
    const voucher = await db.vouchers.get(voucherId);
    if (!voucher || voucher.status !== 'AVAILABLE') {
      throw new Error('الكرت غير متاح للحجز.');
    }
    await db.vouchers.update(voucherId, { status: 'RESERVED' });
    return { ...voucher, status: 'RESERVED' };
  }

  async completeSale(voucherId: string, buyerId: string, buyerName: string, txId: string): Promise<void> {
    await db.vouchers.update(voucherId, {
      status: 'SOLD',
      soldToUserId: buyerId,
      soldToName: buyerName,
      soldAt: new Date().toISOString(),
      saleTransactionId: txId,
    });
  }
}

export const mockUserManager = new MockUserManagerAdapter();
