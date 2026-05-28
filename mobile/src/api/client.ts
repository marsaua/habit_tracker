// mobile/src/api/client.ts
import Constants from 'expo-constants';
import { useAppStore } from '../store/useAppStore';

const BASE_URL = Constants.expoConfig?.extra?.apiBaseUrl as string | undefined;
if (!BASE_URL) {
  throw new Error('apiBaseUrl is not configured in app.json extra. Set it before building.');
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { token?: string } = {}
): Promise<T> {
  const { token, ...rest } = options;
  const res = await fetch(`${BASE_URL}${path}`, {
    ...rest,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(rest.headers as Record<string, string> | undefined ?? {}),
    },
  });
  let data: Record<string, unknown> = {};
  try { data = await res.json(); } catch { /* non-JSON body (e.g. 502 gateway error) */ }
  if (!res.ok) {
    const err = new ApiError(res.status, (data?.message as string) ?? 'Request failed');
    if (res.status === 401) {
      useAppStore.getState().clearAuth();
    }
    throw err;
  }
  return data as T;
}
