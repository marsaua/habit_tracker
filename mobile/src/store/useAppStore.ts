// mobile/src/store/useAppStore.ts
import { create } from 'zustand';
import { Habit, CompletionMap } from '../types';

interface AppState {
  token: string | null;
  userId: string | null;
  habits: Habit[];
  completions: CompletionMap;
  viewYear: number;
  viewMonth: number; // 0-indexed

  setAuth: (token: string, userId: string) => void;
  clearAuth: () => void;
  setHabits: (habits: Habit[]) => void;
  setCompletions: (map: CompletionMap) => void;
  upsertCompletion: (habitId: string, date: string, value: number) => void;
  setViewMonth: (year: number, month: number) => void;
}

const now = new Date();

export const useAppStore = create<AppState>((set) => ({
  token: null,
  userId: null,
  habits: [],
  completions: {},
  viewYear: now.getFullYear(),
  viewMonth: now.getMonth(),

  setAuth: (token, userId) => set({ token, userId }),
  clearAuth: () => {
    const n = new Date();
    set({ token: null, userId: null, habits: [], completions: {}, viewYear: n.getFullYear(), viewMonth: n.getMonth() });
  },
  setHabits: (habits) => set({ habits }),
  setCompletions: (completions) => set({ completions }),
  upsertCompletion: (habitId, date, value) =>
    set((state) => ({
      completions: {
        ...state.completions,
        [habitId]: { ...(state.completions[habitId] ?? {}), [date]: value },
      },
    })),
  setViewMonth: (viewYear, viewMonth) => set({ viewYear, viewMonth }),
}));
