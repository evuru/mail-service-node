import axios from 'axios';
import { useAppStore } from '../store/appStore';

/**
 * Client for the /v2 API. It signs each call with the selected app's key, so the
 * dashboard uses exactly what a developer would. v2 errors come back as
 * { name, message }; this turns them into a plain Error with that message.
 */
export const v2 = axios.create({ baseURL: '/v2', headers: { 'Content-Type': 'application/json' } });

v2.interceptors.request.use((config) => {
  const key = useAppStore.getState().selectedApp?.api_key;
  if (key) config.headers['X-API-KEY'] = key;
  return config;
});

v2.interceptors.response.use(
  (res) => res,
  (err) => {
    const data = err.response?.data as { message?: string; error?: string } | undefined;
    const e = new Error(data?.message || data?.error || err.message || 'Request failed') as Error & { status?: number };
    e.status = err.response?.status;
    return Promise.reject(e);
  },
);

export interface V2List<T> { object: 'list'; has_more: boolean; data: T[] }

export async function v2List<T>(path: string, params: Record<string, string | number | undefined> = {}): Promise<V2List<T>> {
  const { data } = await v2.get<V2List<T>>(path, { params });
  return data;
}
