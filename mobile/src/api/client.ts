// mobile/src/api/client.ts
import Constants from 'expo-constants';

const BASE_URL: string = Constants.expoConfig?.extra?.apiBaseUrl ?? '';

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
  const data = await res.json();
  if (!res.ok) throw new ApiError(res.status, data.message ?? 'Request failed');
  return data as T;
}
