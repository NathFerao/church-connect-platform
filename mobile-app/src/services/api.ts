import axios from 'axios';
import * as SecureStore from 'expo-secure-store';

// Development URL: EXPO_PUBLIC_DEV_API_URL from mobile-app/.env (written by `npm run setup:local`),
// else the fallback LAN IP. Release builds always use the production URL, so a local .env can
// never leak into an EAS build or OTA update.
export const API_BASE_URL = __DEV__
  ? process.env.EXPO_PUBLIC_DEV_API_URL || 'http://192.168.0.35:5000/api/v1' // Local dev — your machine's LAN IP
  : 'https://church-connect-api-qylf.onrender.com/api/v1'; // Production

/** Scheme + host (+ port) of the API, e.g. `https://host` for `https://host/api/v1`. Uploads are served from here. */
export const API_ORIGIN = getOrigin(API_BASE_URL);

/** Returns the `scheme://host[:port]` part of an absolute URL, or '' when there is none. */
export function getOrigin(url: string): string {
  return url.match(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]+/i)?.[0] ?? '';
}

const api = axios.create({
  baseURL: API_BASE_URL,
});

// Request interceptor - attach token
api.interceptors.request.use(async (config) => {
  const token = await SecureStore.getItemAsync('auth_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Called on any 401 so the app fully logs out. The auth store registers it
// (the store imports this module, so importing the store here would be circular).
let unauthorizedHandler: (() => Promise<void> | void) | null = null;

export function setUnauthorizedHandler(handler: (() => Promise<void> | void) | null) {
  unauthorizedHandler = handler;
}

// Response interceptor - handle 401
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (error.response?.status === 401) {
      await SecureStore.deleteItemAsync('auth_token');
      try {
        await unauthorizedHandler?.();
      } catch {
        // Never mask the original 401
      }
    }
    return Promise.reject(error);
  }
);

export default api;