export interface User {
  id: string;
  email: string;
  notificationsEnabled: boolean;
  notificationTime: string; // "HH:MM"
}

export interface Habit {
  id: string;
  name: string;
  type: 'binary' | 'quantified';
  unit?: string;
  goal?: number;
  color: string;
  ring_order: number;
}

export interface Completion {
  habit_id: string;
  date: string; // "YYYY-MM-DD"
  value: number;
}

// habitId -> dateStr -> value
export type CompletionMap = Record<string, Record<string, number>>;
