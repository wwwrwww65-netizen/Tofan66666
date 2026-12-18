import { create } from 'zustand';
import { db } from '../lib/db';
import type { User } from '../types/models';

export type ThemeMode = 'light' | 'dark' | 'system';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  message?: string;
}

interface AppStoreState {
  currentUser: User | null;
  authHydrated: boolean;
  theme: ThemeMode;
  toasts: ToastItem[];
  hydrateAuth: () => Promise<void>;
  setSessionUser: (user: User, remember?: boolean) => void;
  refreshCurrentUser: () => Promise<void>;
  logout: () => void;
  setTheme: (mode: ThemeMode) => void;
  addToast: (toast: Omit<ToastItem, 'id'>) => void;
  removeToast: (id: string) => void;
}

const THEME_STORAGE_KEY = 'tufan_theme_mode';
const SESSION_STORAGE_KEY = 'tufan_demo_session_uid';

export function applyThemeToDocument(mode: ThemeMode) {
  if (typeof document === 'undefined') return;
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = mode === 'dark' || (mode === 'system' && prefersDark);
  document.documentElement.classList.toggle('dark', isDark);
}

function getInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
  } catch {
    // ignore
  }
  return 'system';
}

export const useAppStore = create<AppStoreState>((set, get) => {
  const initialTheme = getInitialTheme();
  applyThemeToDocument(initialTheme);

  return {
    currentUser: null,
    authHydrated: false,
    theme: initialTheme,
    toasts: [],

    hydrateAuth: async () => {
      try {
        const uid =
          localStorage.getItem(SESSION_STORAGE_KEY) || sessionStorage.getItem(SESSION_STORAGE_KEY);
        if (uid) {
          const user = await db.users.get(uid);
          if (user && user.status === 'ACTIVE') {
            set({ currentUser: user, authHydrated: true });
            return;
          }
        }
      } catch {
        // ignore storage errors
      }
      set({ currentUser: null, authHydrated: true });
    },

    setSessionUser: (user, remember = true) => {
      try {
        if (remember) {
          localStorage.setItem(SESSION_STORAGE_KEY, user.id);
          sessionStorage.removeItem(SESSION_STORAGE_KEY);
        } else {
          sessionStorage.setItem(SESSION_STORAGE_KEY, user.id);
          localStorage.removeItem(SESSION_STORAGE_KEY);
        }
      } catch {
        // ignore
      }
      set({ currentUser: user, authHydrated: true });
    },

    refreshCurrentUser: async () => {
      const current = get().currentUser;
      if (!current) return;
      const fresh = await db.users.get(current.id);
      if (!fresh || fresh.status !== 'ACTIVE') {
        get().logout();
      } else {
        set({ currentUser: fresh });
      }
    },

    logout: () => {
      try {
        localStorage.removeItem(SESSION_STORAGE_KEY);
        sessionStorage.removeItem(SESSION_STORAGE_KEY);
      } catch {
        // ignore
      }
      set({ currentUser: null });
    },

    setTheme: (mode) => {
      try {
        localStorage.setItem(THEME_STORAGE_KEY, mode);
      } catch {
        // ignore
      }
      applyThemeToDocument(mode);
      set({ theme: mode });
    },

    addToast: (toast) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      set((s) => ({ toasts: [...s.toasts, { ...toast, id }] }));
      window.setTimeout(() => {
        get().removeToast(id);
      }, 4200);
    },

    removeToast: (id) => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    },
  };
});
