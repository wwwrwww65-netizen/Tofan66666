/**
 * Firestore Security Rules Verification Matrix (Reference Test Spec)
 * Validates the 12 Dirty Dozen adversarial payloads against firestore.rules.
 */

export interface SecurityTestCase {
  id: string;
  name: string;
  actor: 'UNAUTHENTICATED' | 'UNVERIFIED_USER' | 'ACTIVE_BUYER' | 'OTHER_USER' | 'ADMIN';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  expected: 'ALLOW' | 'DENY';
  rationale: string;
}

export const SECURITY_TEST_MATRIX: SecurityTestCase[] = [
  {
    id: 'DD-01',
    name: 'Role self-escalation on registration',
    actor: 'OTHER_USER',
    operation: 'create',
    path: '/users/user_attacker',
    expected: 'DENY',
    rationale: 'Self-registration must enforce role in [DISTRIBUTOR, CUSTOMER], status == PENDING, creditLimit == 0, outstandingDebt == 0.',
  },
  {
    id: 'DD-02',
    name: 'Buyer tampering with own creditLimit',
    actor: 'ACTIVE_BUYER',
    operation: 'update',
    path: '/users/buyer_1',
    expected: 'DENY',
    rationale: 'Buyer update only permits affectedKeys [outstandingDebt, lastAlertThreshold, lastSaleTxId, updatedAt].',
  },
  {
    id: 'DD-03',
    name: 'Buyer reducing own outstandingDebt',
    actor: 'ACTIVE_BUYER',
    operation: 'update',
    path: '/users/buyer_1',
    expected: 'DENY',
    rationale: 'Buyer debt update must strictly increase debt by exact atomic SALE transaction amount.',
  },
  {
    id: 'DD-04',
    name: 'Stealing voucher without atomic transaction',
    actor: 'ACTIVE_BUYER',
    operation: 'update',
    path: '/vouchers/vch_100',
    expected: 'DENY',
    rationale: 'Voucher SOLD transition requires existsAfter(transactions/saleTransactionId) and getAfter(users/uid) debt increment.',
  },
  {
    id: 'DD-05',
    name: 'Purchasing above credit limit',
    actor: 'ACTIVE_BUYER',
    operation: 'update',
    path: '/vouchers/vch_1000',
    expected: 'DENY',
    rationale: 'Atomic check requires getAfter(users/uid).data.outstandingDebt <= creditLimit.',
  },
  {
    id: 'DD-06',
    name: 'Underpaying in SALE transaction',
    actor: 'ACTIVE_BUYER',
    operation: 'create',
    path: '/transactions/tx_fake',
    expected: 'DENY',
    rationale: 'Transaction amount must equal voucher.price.',
  },
  {
    id: 'DD-07',
    name: 'Scraping /users collection PII',
    actor: 'ACTIVE_BUYER',
    operation: 'list',
    path: '/users',
    expected: 'DENY',
    rationale: 'Only isAdmin() can list /users.',
  },
  {
    id: 'DD-08',
    name: 'Mutating immutable transaction ledger',
    actor: 'ADMIN',
    operation: 'update',
    path: '/transactions/tx_1',
    expected: 'DENY',
    rationale: 'Transactions are strictly append-only (allow update, delete: if false).',
  },
  {
    id: 'DD-09',
    name: 'Re-purchasing an already SOLD voucher',
    actor: 'ACTIVE_BUYER',
    operation: 'update',
    path: '/vouchers/vch_sold',
    expected: 'DENY',
    rationale: 'Non-admin update requires existing().status == AVAILABLE.',
  },
  {
    id: 'DD-10',
    name: 'Inflating stockSummary counters',
    actor: 'ACTIVE_BUYER',
    operation: 'update',
    path: '/stockSummary/counts',
    expected: 'DENY',
    rationale: 'Buyer can only decrement total stock count by exactly 1 with no category increasing.',
  },
  {
    id: 'DD-11',
    name: 'Unverified email attempting write',
    actor: 'UNVERIFIED_USER',
    operation: 'create',
    path: '/users/unverified_1',
    expected: 'DENY',
    rationale: 'isVerifiedUser() requires request.auth.token.email_verified == true.',
  },
  {
    id: 'DD-12',
    name: 'Admin reading and approving registration',
    actor: 'ADMIN',
    operation: 'update',
    path: '/users/buyer_pending',
    expected: 'ALLOW',
    rationale: 'Verified admin email or /admins/{uid} entry passes isAdmin() with full schema validation.',
  },
];
