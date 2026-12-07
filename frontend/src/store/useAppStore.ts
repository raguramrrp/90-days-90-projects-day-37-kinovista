import { create } from 'zustand';
import type { User } from '../types';
import { getToken, setToken } from '../api/client';

interface AppState {
  user: User | null;
  setUser: (user: User | null, token?: string | null) => void;
  logout: () => void;
}

const storedUser = (() => {
  try {
    const raw = localStorage.getItem('kinovista_user');
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
})();

export const useAppStore = create<AppState>((set) => ({
  user: getToken() ? storedUser : null,
  setUser: (user, token) => {
    if (token !== undefined) {
      setToken(token);
    }
    if (user) {
      localStorage.setItem('kinovista_user', JSON.stringify(user));
    } else {
      localStorage.removeItem('kinovista_user');
    }
    set({ user });
  },
  logout: () => {
    setToken(null);
    localStorage.removeItem('kinovista_user');
    set({ user: null });
  },
}));
