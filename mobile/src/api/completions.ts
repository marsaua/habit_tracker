// mobile/src/api/completions.ts
import { apiFetch } from './client';
import { Completion, CompletionMap } from '../types';

export interface LogPayload {
  // snake_case to match n8n webhook schema
  habit_id: string;
  date: string;
  value: number;
}

export async function logCompletion(token: string, payload: LogPayload) {
  return apiFetch<Completion>('/completions', {
    method: 'POST', token, body: JSON.stringify(payload),
  });
}

export async function getMonthCompletions(
  token: string, year: number, month: number
): Promise<CompletionMap> {
  const start = `${year}-${String(month + 1).padStart(2, '0')}-01`;
  const lastDay = new Date(year, month + 1, 0).getDate();
  const end = `${year}-${String(month + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  const { completions } = await apiFetch<{ completions: Completion[] }>(
    `/history?start=${start}&end=${end}`,
    { token }
  );
  const map: CompletionMap = {};
  for (const c of completions) {
    if (!map[c.habit_id]) map[c.habit_id] = {};
    map[c.habit_id][c.date] = c.value;
  }
  return map;
}
