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

/**
 * One page of the backend's paginated list shape, for paging tests.
 * `totalPages` defaults to `ceil(total / limit)`.
 */
export const paginatedPage = <T>(
  items: T[],
  { page = 1, limit = 20, total = items.length, totalPages }: { page?: number; limit?: number; total?: number; totalPages?: number } = {}
) =>
  ok({
    success: true,
    data: {
      data: items,
      pagination: { page, limit, total, totalPages: totalPages ?? Math.max(1, Math.ceil(total / limit)) },
    },
  });

/** Reads the query params of a GET URL, e.g. `queryOf(url).get('page')`. */
export const queryOf = (url: string) => new URLSearchParams(url.split('?')[1] ?? '');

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
 * if a page starts calling an endpoint nobody stubbed. Each handler receives
 * the full URL, so it can answer by query params (page, search, role…).
 */
export function routeGet(routes: Record<string, (url: string) => Promise<unknown>>) {
  apiMock.get.mockImplementation((url: string) => {
    const path = url.split('?')[0];
    const key = Object.keys(routes)
      .sort((a, b) => b.length - a.length)
      .find((k) => path === k || path.startsWith(k));
    if (key) return routes[key](url);
    return Promise.reject(new Error(`Unexpected GET ${url}`));
  });
}
