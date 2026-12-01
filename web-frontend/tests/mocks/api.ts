/**
 * Shared mock for `@/lib/api` (the axios instance). Page tests do:
 *
 *   vi.mock('@/lib/api', () => import('../mocks/api'));
 *   import { apiMock } from '../mocks/api';
 *
 * and then configure `apiMock.get.mockImplementation(...)` etc.
 * No request ever reaches the network.
 */
import { vi } from 'vitest';

type Handler = (url: string, ...rest: unknown[]) => Promise<unknown>;

export const apiMock = {
  get: vi.fn<Handler>(),
  post: vi.fn<Handler>(),
  put: vi.fn<Handler>(),
  patch: vi.fn<Handler>(),
  delete: vi.fn<Handler>(),
};

export default apiMock;

/** Wraps a body the way axios does: `{ data: body }`. */
export const ok = (body: unknown) => Promise.resolve({ data: body });

/** The backend's paginated list shape: `{ success, data: { data: [...], pagination } }`. */
export const paginated = <T>(items: T[], total = items.length) =>
  ok({
    success: true,
    data: {
      data: items,
      pagination: { page: 1, limit: 50, total, totalPages: 1 },
    },
  });

/** The backend's single-object shape: `{ success, data }`. */
export const single = (data: unknown) => ok({ success: true, data });

/**
 * An axios-like rejection carrying an HTTP status and the backend's `{ error }` body.
 * Create it lazily, e.g. `apiMock.post.mockImplementation(() => apiError(400, 'x'))`,
 * otherwise Node reports the pre-built rejected promise as unhandled.
 */
export const apiError = (status: number, error: string) =>
  Promise.reject({ response: { status, data: { success: false, error } } });

/**
 * Routes GET calls by URL prefix. Unmatched URLs reject, so a test fails loudly
 * if a page starts calling an endpoint nobody stubbed.
 */
export function routeGet(routes: Record<string, () => Promise<unknown>>) {
  apiMock.get.mockImplementation((url: string) => {
    const path = url.split('?')[0];
    const key = Object.keys(routes)
      .sort((a, b) => b.length - a.length)
      .find((k) => path === k || path.startsWith(k));
    if (key) return routes[key]();
    return Promise.reject(new Error(`Unexpected GET ${url}`));
  });
}
