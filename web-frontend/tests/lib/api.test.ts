import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios';
import api from '@/lib/api';
import { useAuthStore } from '@/lib/stores/auth.store';
import { church, makeUser } from '../utils/auth';

/**
 * Replaces axios' network adapter so nothing leaves the process. Returns the
 * captured request configs.
 */
function stubAdapter(status = 200, body: unknown = { success: true }) {
  const seen: InternalAxiosRequestConfig[] = [];
  const adapter: AxiosAdapter = async (config) => {
    seen.push(config);
    const response = { data: body, status, statusText: String(status), headers: {}, config };
    if (status >= 400) {
      const err = Object.assign(new Error(`Request failed with status code ${status}`), {
        isAxiosError: true,
        config,
        response,
      });
      throw err;
    }
    return response;
  };
  api.defaults.adapter = adapter;
  return seen;
}

describe('lib/api', () => {
  const originalAdapter = api.defaults.adapter;
  afterEach(() => {
    api.defaults.adapter = originalAdapter;
    vi.unstubAllEnvs();
  });

  it('defaults the base URL to http://localhost:5000/api/v1', () => {
    expect(api.defaults.baseURL).toBe('http://localhost:5000/api/v1');
  });

  it('reads the base URL from NEXT_PUBLIC_API_BASE when set', async () => {
    vi.stubEnv('NEXT_PUBLIC_API_BASE', 'https://api.example.com/api/v1');
    vi.resetModules();
    const fresh = (await import('@/lib/api')).default;
    expect(fresh.defaults.baseURL).toBe('https://api.example.com/api/v1');
  });

  it('sends JSON and has a 10s timeout', () => {
    expect(api.defaults.timeout).toBe(10_000);
    expect(api.defaults.headers['Content-Type']).toBe('application/json');
  });

  it('attaches "Authorization: Bearer <token>" from the auth store', async () => {
    useAuthStore.getState().setAuth(makeUser(), 'jwt-123', church);
    const seen = stubAdapter();

    await api.get('/announcements');

    expect(seen).toHaveLength(1);
    expect(seen[0].headers.Authorization).toBe('Bearer jwt-123');
    expect(seen[0].url).toBe('/announcements');
  });

  it('reads the token at request time (picks up a later login)', async () => {
    const seen = stubAdapter();
    await api.get('/a');
    useAuthStore.getState().setAuth(makeUser(), 'later-token', church);
    await api.get('/b');

    expect(seen[0].headers.Authorization).toBeUndefined();
    expect(seen[1].headers.Authorization).toBe('Bearer later-token');
  });

  it('does not attach an Authorization header when logged out', async () => {
    const seen = stubAdapter();
    await api.get('/auth/profile');
    expect(seen[0].headers.Authorization).toBeUndefined();
  });

  it('logs the user out on a 401 and still rejects the request', async () => {
    useAuthStore.getState().setAuth(makeUser(), 'expired', church);
    stubAdapter(401, { success: false, error: 'Invalid token' });

    await expect(api.get('/announcements')).rejects.toMatchObject({
      response: { status: 401 },
    });

    const s = useAuthStore.getState();
    expect(s.token).toBeNull();
    expect(s.user).toBeNull();
    expect(s.church).toBeNull();
  });

  it.each([400, 403, 404, 500])('keeps the user logged in on a %i error', async (status) => {
    useAuthStore.getState().setAuth(makeUser(), 'still-valid', church);
    stubAdapter(status, { success: false, error: 'nope' });

    await expect(api.get('/x')).rejects.toMatchObject({ response: { status } });

    expect(useAuthStore.getState().token).toBe('still-valid');
    expect(useAuthStore.getState().user).not.toBeNull();
  });

  it('keeps the user logged in on a network error (no response)', async () => {
    useAuthStore.getState().setAuth(makeUser(), 'still-valid', church);
    api.defaults.adapter = async () => {
      throw Object.assign(new Error('Network Error'), { isAxiosError: true });
    };

    await expect(api.get('/x')).rejects.toThrow('Network Error');
    expect(useAuthStore.getState().token).toBe('still-valid');
  });
});
