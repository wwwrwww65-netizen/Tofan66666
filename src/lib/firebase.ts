import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const ADMIN_BOOTSTRAP_EMAIL = 'wwwrwww65@gmail.com';
export const NETLIFY_APP_URL = 'https://tofan-wifi.netlify.app';
export const SYNTHETIC_EMAIL_DOMAIN = 'tofan-wifi.local';

export const app = initializeApp(firebaseConfig);

// Pass the explicit provisioned database ID (never rely on default database)
export const firestore = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: Array<{
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }>;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isBootstrapAdminEmail(email?: string | null): boolean {
  return Boolean(email && email.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL.toLowerCase());
}

/**
 * Maps a clean username (or phone number) to a deterministic Firebase Auth email.
 * If the identifier already contains '@', it is returned normalized as-is.
 */
export function identifierToAuthEmail(identifier: string): string {
  const clean = identifier.trim().toLowerCase();
  if (clean.includes('@')) return clean;
  const safeLocal = clean.replace(/[^a-z0-9_.-]/g, '');
  return `${safeLocal}@${SYNTHETIC_EMAIL_DOMAIN}`;
}

export function mapFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'اسم المستخدم أو كلمة المرور غير صحيحة.';
    case 'auth/email-already-in-use':
      return 'اسم المستخدم هذا مسجل مسبقاً، يرجى اختيار اسم مستخدم آخر.';
    case 'auth/weak-password':
      return 'كلمة المرور ضعيفة، يجب أن تتكون من 6 أحرف أو أرقام على الأقل.';
    case 'auth/invalid-email':
      return 'تنسيق اسم المستخدم غير صالح (استخدم أحرف إنجليزية وأرقام فقط بدون مسافات).';
    case 'auth/too-many-requests':
      return 'تم حظر المحاولات مؤقتاً لكثرة المحاولات الخاطئة. يرجى الانتظار قليلاً والمحاولة مجدداً.';
    case 'auth/operation-not-allowed':
      return 'يرجى تفعيل خيار Email/Password من لوحة Firebase (Authentication -> Sign-in method) ليعمل التسجيل والدخول باسم المستخدم وكلمة المرور.';
    case 'auth/network-request-failed':
      return 'تعذر الاتصال بالسيرفر، تأكد من توفر الإنترنت أو إعدادات Walled Garden في المايكروتك.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'تم إلغاء نافذة تسجيل الدخول بحساب Google.';
    case 'auth/unauthorized-domain':
      return 'الدومين الحالي غير مصرح به في Firebase Authentication. أضف tofan-wifi.netlify.app في قائمة Authorized domains.';
    default:
      return 'تعذر إتمام العملية حالياً. يرجى المحاولة مرة أخرى.';
  }
}

export async function signInWithCredentials(
  usernameOrEmail: string,
  password: string
): Promise<FirebaseUser> {
  const email = identifierToAuthEmail(usernameOrEmail);
  const result = await signInWithEmailAndPassword(auth, email, password);
  return result.user;
}

export async function registerWithCredentials(
  username: string,
  password: string
): Promise<FirebaseUser> {
  const email = identifierToAuthEmail(username);
  const result = await createUserWithEmailAndPassword(auth, email, password);
  return result.user;
}

export async function signInWithGooglePopup(): Promise<FirebaseUser> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

/**
 * Strips keys with `undefined` values because Firestore rejects undefined properties.
 */
export function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const cleaned: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      cleaned[k] = v;
    }
  }
  return cleaned as T;
}

// Validate Firestore connectivity once on startup
let connectionTested = false;
export async function testFirestoreConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(firestore, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error(
        'Please check your Firebase configuration or network connection (client is offline).'
      );
    }
  }
}
