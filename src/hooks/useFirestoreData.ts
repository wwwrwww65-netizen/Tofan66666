import { useEffect, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  firestore,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  DEFAULT_SYSTEM_SETTINGS,
  EMPTY_STOCK_SUMMARY,
  type AppNotification,
  type AuditLog,
  type ProfileMapping,
  type StockSummary,
  type SystemSettings,
  type Transaction,
  type User,
  type Voucher,
  type VoucherBatch,
} from '../types/models';

export function useSystemSettings(enabled = true): SystemSettings {
  const [settings, setSettings] = useState<SystemSettings>(DEFAULT_SYSTEM_SETTINGS);

  useEffect(() => {
    if (!enabled) return;
    const unsub = onSnapshot(
      doc(firestore, 'settings', 'default'),
      (snap) => {
        if (snap.exists()) {
          setSettings(snap.data() as SystemSettings);
        } else {
          setSettings(DEFAULT_SYSTEM_SETTINGS);
        }
      },
      (err) => {
        // Fallback gracefully to defaults if unauthenticated
        if (!String(err).toLowerCase().includes('permission')) {
          handleFirestoreError(err, OperationType.GET, 'settings/default');
        }
      }
    );
    return () => unsub();
  }, [enabled]);

  return settings;
}

export function useStockSummary(enabled = true): StockSummary {
  const [summary, setSummary] = useState<StockSummary>(EMPTY_STOCK_SUMMARY);

  useEffect(() => {
    if (!enabled) return;
    const unsub = onSnapshot(
      doc(firestore, 'stockSummary', 'counts'),
      (snap) => {
        if (snap.exists()) {
          setSummary(snap.data() as StockSummary);
        } else {
          setSummary(EMPTY_STOCK_SUMMARY);
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, 'stockSummary/counts');
      }
    );
    return () => unsub();
  }, [enabled]);

  return summary;
}

export function useBuyerVouchers(userId: string | undefined): {
  vouchers: Voucher[];
  loading: boolean;
} {
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!userId) {
      setVouchers([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const q = query(
      collection(firestore, 'vouchers'),
      where('soldToUserId', '==', userId),
      limit(150)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as Voucher)
          .sort((a, b) => (b.soldAt || b.createdAt).localeCompare(a.soldAt || a.createdAt));
        setVouchers(list);
        setLoading(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'vouchers')
    );
    return () => unsub();
  }, [userId]);

  return { vouchers, loading };
}

export function useBuyerTransactions(userId: string | undefined): {
  transactions: Transaction[];
  loading: boolean;
} {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!userId) {
      setTransactions([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const q = query(
      collection(firestore, 'transactions'),
      where('userId', '==', userId),
      limit(200)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as Transaction)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setTransactions(list);
        setLoading(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'transactions')
    );
    return () => unsub();
  }, [userId]);

  return { transactions, loading };
}

export function useNotifications(userId: string | undefined, isAdmin: boolean): AppNotification[] {
  const [items, setItems] = useState<AppNotification[]>([]);

  useEffect(() => {
    if (!userId) {
      setItems([]);
      return;
    }
    const targetId = isAdmin ? 'ADMIN' : userId;
    const q = query(
      collection(firestore, 'notifications'),
      where('userId', '==', targetId),
      limit(60)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as AppNotification)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setItems(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
    );
    return () => unsub();
  }, [userId, isAdmin]);

  return items;
}

export function useAdminUsers(enabled = true): { users: User[]; loading: boolean } {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    const q = query(collection(firestore, 'users'), limit(500));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as User)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setUsers(list);
        setLoading(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'users')
    );
    return () => unsub();
  }, [enabled]);

  return { users, loading };
}

export function useAdminVouchers(enabled = true): { vouchers: Voucher[]; loading: boolean } {
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    const q = query(collection(firestore, 'vouchers'), limit(1000));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as Voucher)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setVouchers(list);
        setLoading(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'vouchers')
    );
    return () => unsub();
  }, [enabled]);

  return { vouchers, loading };
}

export function useAdminTransactions(enabled = true): {
  transactions: Transaction[];
  loading: boolean;
} {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    const q = query(collection(firestore, 'transactions'), limit(500));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as Transaction)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setTransactions(list);
        setLoading(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'transactions')
    );
    return () => unsub();
  }, [enabled]);

  return { transactions, loading };
}

export function useAdminBatches(enabled = true): VoucherBatch[] {
  const [batches, setBatches] = useState<VoucherBatch[]>([]);

  useEffect(() => {
    if (!enabled) return;
    const q = query(collection(firestore, 'voucherBatches'), limit(100));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as VoucherBatch)
          .sort((a, b) => b.importedAt.localeCompare(a.importedAt));
        setBatches(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'voucherBatches')
    );
    return () => unsub();
  }, [enabled]);

  return batches;
}

export function useAdminAuditLogs(enabled = true): AuditLog[] {
  const [logs, setLogs] = useState<AuditLog[]>([]);

  useEffect(() => {
    if (!enabled) return;
    const q = query(collection(firestore, 'auditLogs'), limit(200));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as AuditLog)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setLogs(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'auditLogs')
    );
    return () => unsub();
  }, [enabled]);

  return logs;
}

export function useAdminProfileMappings(enabled = true): ProfileMapping[] {
  const [mappings, setMappings] = useState<ProfileMapping[]>([]);

  useEffect(() => {
    if (!enabled) return;
    const q = query(collection(firestore, 'profileMappings'), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setMappings(snap.docs.map((d) => d.data() as ProfileMapping));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'profileMappings')
    );
    return () => unsub();
  }, [enabled]);

  return mappings;
}
