# Security Specification — Tufan Al-Aqsa Auto Sales (Firestore)

## 1. Roles & Identity Tiers
- **Admin (`isAdmin()`)**:
  - Verified Google account with email `wwwrwww65@gmail.com` (`request.auth.token.email_verified == true`), OR
  - Authenticated verified user whose UID exists in `/admins/{uid}`.
- **Active Buyer (`isActiveBuyer()`)**:
  - Authenticated verified user whose `/users/{uid}` document exists, has `status == 'ACTIVE'`, and `role in ['DISTRIBUTOR', 'CUSTOMER']`.
- **Authenticated Verified User (`isVerifiedUser()`)**:
  - `request.auth != null && request.auth.token.email_verified == true`.

## 2. Core Data Invariants
1. **Default Deny**: Root `match /{document=**} { allow read, write: if false; }`.
2. **PII Isolation**: `/users/{userId}` can ONLY be read (`get`) by `isOwner(userId)` or `isAdmin()`. Listing `/users` is strictly `isAdmin()`.
3. **Self-Registration Guard**: A new verified user can create `/users/{uid}` ONLY with `role in ['DISTRIBUTOR', 'CUSTOMER']`, `status == 'PENDING'`, `creditLimit == 0`, `outstandingDebt == 0`, and `email == request.auth.token.email`.
4. **Atomic 3-Way Voucher Purchase**:
   - Buyer can transition a voucher from `AVAILABLE` → `SOLD` ONLY inside an atomic transaction that simultaneously:
     1. Creates `/transactions/{txId}` (`type == 'SALE'`, `userId == uid`, `voucherId == voucherId`, `amount == voucher.price`).
     2. Updates `/users/{uid}` setting `outstandingDebt == prevDebt + voucher.price` (strictly `<= creditLimit`) and `lastSaleTxId == txId`.
     3. Decrements `/stockSummary/counts` by exactly 1 across categories without incrementing any category.
5. **Immutable Financial & Audit Logs**: `/transactions` and `/auditLogs` forbid `update` and `delete` for all users.
6. **Terminal Voucher States**: Non-admins can NEVER modify any voucher whose `status != 'AVAILABLE'`.
7. **Strict Schema & ID Hygiene**: Every document ID validated against `^[a-zA-Z0-9_\-]+$`, every string length-bounded, strict `hasAll` + `hasOnly` on creates, and `affectedKeys().hasOnly(...)` on non-admin updates.

## 3. Dirty Dozen Attack Payloads (Adversarial Verification Checklist)
1. **Role Self-Escalation**: Non-admin creates `/users/{uid}` with `role: 'ADMIN'` or `status: 'ACTIVE'` -> MUST DENY.
2. **Credit Limit Tampering**: Active buyer updates own `/users/{uid}` changing `creditLimit` from 5000 to 999999 -> MUST DENY.
3. **Debt Forgery / Reduction**: Active buyer updates own `/users/{uid}` reducing `outstandingDebt` -> MUST DENY.
4. **Free Voucher Grab (Missing Transaction)**: Active buyer updates `/vouchers/{vId}` to `status: 'SOLD'` without creating matching `/transactions/{txId}` -> MUST DENY.
5. **Credit Limit Bypass**: Active buyer attempts voucher purchase where `outstandingDebt + price > creditLimit` -> MUST DENY.
6. **Price Tampering on Sale**: Active buyer creates `/transactions/{txId}` with `amount: 0` for a 500 YER voucher -> MUST DENY.
7. **PII Directory Scraping**: Signed-in distributor tries to `list` `/users` or `get` another user's `/users/{otherUid}` -> MUST DENY.
8. **Ledger Mutation**: Signed-in user or admin attempts to `update` or `delete` a `/transactions/{txId}` record -> MUST DENY.
9. **Double-Spend / Terminal State Override**: Active buyer attempts to re-buy an already `SOLD` or `VOID` voucher -> MUST DENY.
10. **Stock Counter Inflation**: Active buyer tries to increment `stockSummary/counts.c1000` -> MUST DENY.
11. **Unverified Email Write**: User with `email_verified: false` tries to register or purchase -> MUST DENY.
12. **Payload Bloat / Injection**: User submits a 10,000-char `fullName` or path-traversal ID `../admin` -> MUST DENY.
