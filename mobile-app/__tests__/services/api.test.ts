import * as SecureStore from 'expo-secure-store';
import { waitFor } from '@testing-library/react-native';
import { AxiosError } from 'axios';
import type { AxiosInstance, InternalAxiosRequestConfig } from 'axios';

const DEV_URL = 'http://192.168.0.35:5000/api/v1';
const PROD_URL = 'https://church-connect-api-qylf.onrender.com/api/v1';

const store = (SecureStore as any).__store as Map<string, string>;

/** Loads a fresh copy of src/services/api.ts with __DEV__ forced to `dev`. */
function loadApi(dev: boolean): AxiosInstance {
  const g = global as any;
  const previous = g.__DEV__;
  g.__DEV__ = dev;
  let api!: AxiosInstance;
  jest.isolateModules(() => {
    api = require('../../src/services/api').default;
  });
  g.__DEV__ = previous;
  return api;
}

/** Replaces the network layer: records each outgoing config and answers with `status`. */
function stubAdapter(api: AxiosInstance, status = 200) {
  const seen: InternalAxiosRequestConfig[] = [];
  api.defaults.adapter = async (config) => {
    seen.push(config);
    const response = { data: { success: status < 400 }, status, statusText: '', headers: {}, config };
    // A custom adapter has to reject non-2xx responses itself, like axios's built-in ones do.
    if (status >= 400) {
      throw new AxiosError(`Request failed with status code ${status}`, 'ERR_BAD_RESPONSE', config, null, response);
    }
    return response;
  };
  return seen;
}

beforeEach(() => store.clear());

describe('api base URL', () => {
  it('uses the LAN development URL when __DEV__ is true', () => {
    expect(loadApi(true).defaults.baseURL).toBe(DEV_URL);
  });

  it('uses EXPO_PUBLIC_DEV_API_URL in development when it is set', () => {
    process.env.EXPO_PUBLIC_DEV_API_URL = 'http://10.0.2.2:5000/api/v1';
    try {
      expect(loadApi(true).defaults.baseURL).toBe('http://10.0.2.2:5000/api/v1');
    } finally {
      delete process.env.EXPO_PUBLIC_DEV_API_URL;
    }
  });

  it('ignores EXPO_PUBLIC_DEV_API_URL in release builds', () => {
    process.env.EXPO_PUBLIC_DEV_API_URL = 'http://10.0.2.2:5000/api/v1';
    try {
      expect(loadApi(false).defaults.baseURL).toBe(PROD_URL);
    } finally {
      delete process.env.EXPO_PUBLIC_DEV_API_URL;
    }
  });

  it('uses the production Render URL when __DEV__ is false', () => {
    expect(loadApi(false).defaults.baseURL).toBe(PROD_URL);
  });
});

describe('request interceptor', () => {
  it('attaches auth_token from SecureStore as a Bearer header', async () => {
    store.set('auth_token', 'abc123');
    const api = loadApi(true);
    const seen = stubAdapter(api);

    await api.get('/announcements');

    expect(SecureStore.getItemAsync).toHaveBeenCalledWith('auth_token');
    expect(seen[0].headers.Authorization).toBe('Bearer abc123');
    expect(seen[0].baseURL).toBe(DEV_URL);
  });

  it('sends no Authorization header when there is no token', async () => {
    const api = loadApi(true);
    const seen = stubAdapter(api);

    await api.get('/announcements');

    expect(seen[0].headers.Authorization).toBeUndefined();
  });
});

describe('response interceptor', () => {
  it('deletes the stored token on a 401 and still rejects', async () => {
    store.set('auth_token', 'expired');
    const api = loadApi(true);
    stubAdapter(api, 401);

    await expect(api.get('/auth/profile')).rejects.toMatchObject({ response: { status: 401 } });
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith('auth_token');
    expect(store.has('auth_token')).toBe(false);
  });

  it('keeps the token on other errors', async () => {
    store.set('auth_token', 'still-good');
    const api = loadApi(true);
    stubAdapter(api, 500);

    await expect(api.get('/events')).rejects.toMatchObject({ response: { status: 500 } });
    expect(SecureStore.deleteItemAsync).not.toHaveBeenCalled();
    expect(store.get('auth_token')).toBe('still-good');
  });

});

describe('[#24] a 401 fully logs the user out', () => {
  /**
   * Loads the real api client and auth store from one fresh module registry, so the
   * interceptor and the store see each other whichever side the fix lives in.
   * The network answers 401 for `failingUrl` and 200 for everything else (e.g. /auth/logout).
   */
  function loadAppModules(failingUrl: string) {
    let api!: AxiosInstance;
    let useAuthStore!: typeof import('../../src/stores/auth.store').useAuthStore;
    jest.isolateModules(() => {
      api = require('../../src/services/api').default;
      useAuthStore = require('../../src/stores/auth.store').useAuthStore;
    });
    api.defaults.adapter = async (config) => {
      const status = config.url === failingUrl ? 401 : 200;
      const response = { data: { success: status < 400 }, status, statusText: '', headers: {}, config };
      if (status >= 400) {
        throw new AxiosError('Request failed with status code 401', 'ERR_BAD_REQUEST', config, null, response);
      }
      return response;
    };
    return { api, useAuthStore };
  }

  const user = {
    id: 'user-1', email: 'jane@example.com', firstName: 'Jane', lastName: 'Doe',
    role: 'MEMBER', churchId: 'church-1',
  };
  const church = { id: 'church-1', name: 'Grace Chapel', logoUrl: null, primaryColor: '#111111', secondaryColor: '#222222' };

  it('[#24] clears the auth store and all three SecureStore keys when any request returns 401', async () => {
    const { api, useAuthStore } = loadAppModules('/announcements');
    await useAuthStore.getState().setAuth(user, church, 'tok');

    await api.get('/announcements').catch(() => {});

    await waitFor(() => {
      expect(useAuthStore.getState().token).toBeNull();
      expect(useAuthStore.getState().user).toBeNull();
    });
    expect(store.has('auth_token')).toBe(false);
    expect(store.has('auth_user')).toBe(false);
    expect(store.has('auth_church')).toBe(false);
  });

  it('[#24] loadToken ends logged out when the /auth/profile refresh returns 401', async () => {
    const { useAuthStore } = loadAppModules('/auth/profile');
    store.set('auth_token', 'expired');
    store.set('auth_user', JSON.stringify(user));
    store.set('auth_church', JSON.stringify(church));

    await useAuthStore.getState().loadToken();

    await waitFor(() => {
      expect(useAuthStore.getState().token).toBeNull();
      expect(useAuthStore.getState().user).toBeNull();
    });
    expect(useAuthStore.getState().isLoading).toBe(false);
    expect(store.has('auth_token')).toBe(false);
    expect(store.has('auth_user')).toBe(false);
    expect(store.has('auth_church')).toBe(false);
  });
});
