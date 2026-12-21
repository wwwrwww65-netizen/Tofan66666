import { create } from 'zustand';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { doc, getDoc, onSnapshot, type Unsubscribe } from 'firebase/firestore';
import {
  auth,
  firestore,
  handleFirestoreError,
  isBootstrapAdminEmail,
  mapFirebaseAuthError,
  OperationType,
  signInWithCredentials,
  signInWithGooglePopup,
  signOutFirebase,
  testFirestoreConnection,
} from '../lib/firebase';
import { ensureAdminProfile } from '../services/domainService';
import type { User } from '../types/models';

export type ThemeMode = 'light' | 'dark' | 'system';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  message?: string;
}

const THEME_KEY = 'tufan_theme_mode_v1';

export function getStoredTheme(): ThemeMode {
  try {
    const val = localStorage.getItem(THEME_KEY);
    if (val === 'light' || val === 'dark' || val === 'system') return val;
  } catch {
    // Ignore storage errors
  }
  return 'system';
}

export function applyThemeToDocument(mode: ThemeMode) {
  const root = document.documentElement;
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  const isDark = mode === 'dark' || (mode === 'system' && prefersDark);
  root.classList.toggle('dark', isDark);
}

interface AppState {
  firebaseUser: FirebaseUser | null;
  currentUser: User | null;
  authHydrated: boolean;
  signingIn: boolean;
  theme: ThemeMode;
  toasts: ToastMessage[];

  initAuth: () => () => void;
  loginWithPassword: (
    usernameOrEmail: string,
    password: string,
  ) => Promise<{ ok: boolean; user?: User | null; error?: string }>;
  loginWithGoogle: () => Promise<{ ok: boolean; user?: User | null; error?: string }>;
  logout: () => Promise<void>;
  setTheme: (mode: ThemeMode) => void;
  addToast: (toast: Omit<ToastMessage, 'id'>) => void;
  removeToast: (id: string) => void;
}

let userProfileUnsub: Unsubscribe | null = null;
let authUnsub: Unsubscribe | null = null;

export const useAppStore = create<AppState>((set, get) => ({
  firebaseUser: null,
  currentUser: null,
  authHydrated: false,
  signingIn: false,
  theme: getStoredTheme(),
  toasts: [],

  initAuth: () => {
    if (authUnsub) {
      return () => {};
    }

    void testFirestoreConnection();

    authUnsub = onAuthStateChanged(auth, async (fbUser) => {
      if (userProfileUnsub) {
        userProfileUnsub();
        userProfileUnsub = null;
      }

      if (!fbUser) {
        set({ firebaseUser: null, currentUser: null, authHydrated: true });
        return;
      }

      set({ firebaseUser: fbUser });

      if (isBootstrapAdminEmail(fbUser.email) && fbUser.emailVerified) {
        try {
          await ensureAdminProfile(fbUser);
        } catch (err) {
          console.error('Admin bootstrap check failed:', err);
        }
      }

      userProfileUnsub = onSnapshot(
        doc(firestore, 'users', fbUser.uid),
        (snap) => {
          if (snap.exists()) {
            set({ currentUser: snap.data() as User, authHydrated: true });
          } else {
            set({ currentUser: null, authHydrated: true });
          }
        },
        (err) => {
          set({ authHydrated: true });
          handleFirestoreError(err, OperationType.GET, `users/${fbUser.uid}`);
        },
      );
    });

    return () => {};
  },

  loginWithPassword: async (usernameOrEmail, password) => {
    set({ signingIn: true });
    try {
      const fbUser = await signInWithCredentials(usernameOrEmail, password);
      const snap = await getDoc(doc(firestore, 'users', fbUser.uid));
      const profile = snap.exists() ? (snap.data() as User) : null;
      set({ signingIn: false, firebaseUser: fbUser, currentUser: profile });
      return { ok: true, user: profile };
    } catch (err: unknown) {
      set({ signingIn: false });
      return { ok: false, error: mapFirebaseAuthError(err) };
    }
  },

  loginWithGoogle: async () => {
    set({ signingIn: true });
    try {
      const fbUser = await signInWithGooglePopup();
      let profile: User | null = null;
      if (isBootstrapAdminEmail(fbUser.email) && fbUser.emailVerified) {
        profile = await ensureAdminProfile(fbUser);
      } else {
        const snap = await getDoc(doc(firestore, 'users', fbUser.uid));
        profile = snap.exists() ? (snap.data() as User) : null;
      }
      set({ signingIn: false, firebaseUser: fbUser, currentUser: profile });
      return { ok: true, user: profile };
    } catch (err: unknown) {
      set({ signingIn: false });
      return { ok: false, error: mapFirebaseAuthError(err) };
    }
  },

  logout: async () => {
    if (userProfileUnsub) {
      userProfileUnsub();
      userProfileUnsub = null;
    }
    await signOutFirebase();
    set({ firebaseUser: null, currentUser: null });
    get().addToast({
      type: 'info',
      title: 'تم تسجيل الخروج بنجاح',
    });
  },

  setTheme: (mode) => {
    try {
      localStorage.setItem(THEME_KEY, mode);
    } catch {
      // Ignore
    }
    applyThemeToDocument(mode);
    set({ theme: mode });
  },

  addToast: (toast) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    set((state) => ({
      toasts: [...state.toasts, { ...toast, id }],
    }));
    window.setTimeout(() => {
      set((state) => ({
        toasts: state.toasts.filter((t) => t.id !== id),
      }));
    }, 4500);
  },

  removeToast: (id) => {
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    }));
  },
}));
