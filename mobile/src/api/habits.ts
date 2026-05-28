// mobile/src/api/habits.ts
import { apiFetch } from './client';
import { Habit } from '../types';

export function getHabits(token: string) {
  return apiFetch<{ habits: Habit[] }>('/habits', { token });
}

export function createHabit(token: string, data: Omit<Habit, 'id'>) {
  return apiFetch<Habit>('/habits', { method: 'POST', token, body: JSON.stringify(data) });
}

export function updateHabit(token: string, id: string, data: Partial<Omit<Habit, 'id'>>) {
  return apiFetch<Habit>(`/habits/${id}`, { method: 'PUT', token, body: JSON.stringify(data) });
}

export function deleteHabit(token: string, id: string) {
  return apiFetch<{ deleted: boolean }>(`/habits/${id}`, { method: 'DELETE', token });
}
