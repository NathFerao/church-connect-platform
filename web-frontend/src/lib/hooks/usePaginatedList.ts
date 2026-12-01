import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import toast from 'react-hot-toast';
import api from '@/lib/api';

/** Page size used by the list pages. The backend caps `limit` at 200. */
export const DEFAULT_PAGE_SIZE = 20;

export type ListParamValue = string | number | boolean | null | undefined;
export type ListParams = Record<string, ListParamValue>;

export interface UsePaginatedListOptions {
  /** Extra query params (sorting, filters). `undefined`, `null` and `''` values are left out. */
  params?: ListParams;
  pageSize?: number;
  /** When false nothing is fetched (e.g. while the user may still be redirected away). */
  enabled?: boolean;
  /** Toasted when a page fails to load. */
  errorMessage?: string;
}

export interface PaginatedList<T> {
  items: T[];
  /** For in-place updates of loaded items (they stay in place, nothing is refetched). */
  setItems: Dispatch<SetStateAction<T[]>>;
  /** Total matching items on the server (from `pagination.total`). */
  total: number;
  /** Last page loaded so far (0 before the first response). */
  page: number;
  totalPages: number;
  hasMore: boolean;
  /** True until the first page has loaded (or failed). */
  loading: boolean;
  /** True while a "Load more" request is in flight. */
  loadingMore: boolean;
  /** Appends the next page. Ignored while a request is in flight or on the last page. */
  loadMore: () => Promise<void>;
  /** Refetches page 1 and replaces the list (use after creating an item). */
  reload: () => Promise<void>;
}

/** `/path?page=1&limit=20&k=v…` — page and limit first, then the params in the given order. */
export function buildListUrl(path: string, page: number, pageSize: number, params: ListParams = {}) {
  const qs = new URLSearchParams();
  qs.set('page', String(page));
  qs.set('limit', String(pageSize));
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    qs.set(key, String(value));
  }
  return `${path}?${qs.toString()}`;
}

interface PageBody<T> {
  data?: { data?: T[]; pagination?: { total?: number; totalPages?: number } };
}

/**
 * Loads a backend list endpoint one page at a time and accumulates the pages.
 * Reads the `{ data: { data: [...], pagination } }` shape. Changing `path`,
 * `params` or `pageSize` starts again from page 1, and responses that belong
 * to an older query are dropped.
 */
export function usePaginatedList<T extends { id: string }>(
  path: string,
  options: UsePaginatedListOptions = {}
): PaginatedList<T> {
  const { params, pageSize = DEFAULT_PAGE_SIZE, enabled = true, errorMessage = 'Failed to load' } = options;
  // Callers usually pass an inline object, so key the query on its contents.
  const paramsKey = JSON.stringify(params ?? {});

  const [items, setItems] = useState<T[]>([]);
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(enabled);
  const [loadingMore, setLoadingMore] = useState(false);

  // Bumped on every reset so late responses from an older query are ignored.
  const generation = useRef(0);
  const pageRef = useRef(0);
  const totalPagesRef = useRef(0);
  const loadingMoreRef = useRef(false);

  const applyPage = useCallback((body: PageBody<T> | undefined, requested: number, append: boolean) => {
    const list = body?.data?.data ?? [];
    const pagination = body?.data?.pagination;
    const nextTotal = pagination?.total ?? list.length;
    const nextTotalPages = pagination?.totalPages ?? 1;

    pageRef.current = requested;
    totalPagesRef.current = nextTotalPages;
    setPage(requested);
    setTotal(nextTotal);
    setTotalPages(nextTotalPages);
    setItems((prev) => {
      if (!append) return list;
      // Rows can shift between pages when something is created meanwhile; skip repeats.
      const seen = new Set(prev.map((i) => i.id));
      return [...prev, ...list.filter((i) => !seen.has(i.id))];
    });
  }, []);

  const reload = useCallback(async () => {
    const gen = ++generation.current;
    loadingMoreRef.current = false;
    setLoadingMore(false);
    try {
      const res = await api.get(buildListUrl(path, 1, pageSize, JSON.parse(paramsKey)));
      if (gen !== generation.current) return;
      applyPage((res as { data?: PageBody<T> }).data, 1, false);
    } catch {
      if (gen === generation.current) toast.error(errorMessage);
    } finally {
      if (gen === generation.current) setLoading(false);
    }
  }, [path, pageSize, paramsKey, errorMessage, applyPage]);

  const loadMore = useCallback(async () => {
    if (loadingMoreRef.current) return;
    const next = pageRef.current + 1;
    if (pageRef.current === 0 || next > totalPagesRef.current) return;

    loadingMoreRef.current = true;
    setLoadingMore(true);
    const gen = generation.current;
    try {
      const res = await api.get(buildListUrl(path, next, pageSize, JSON.parse(paramsKey)));
      if (gen !== generation.current) return;
      applyPage((res as { data?: PageBody<T> }).data, next, true);
    } catch {
      if (gen === generation.current) toast.error(errorMessage);
    } finally {
      if (gen === generation.current) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [path, pageSize, paramsKey, errorMessage, applyPage]);

  useEffect(() => {
    if (!enabled) return;
    reload();
  }, [enabled, reload]);

  return {
    items,
    setItems,
    total,
    page,
    totalPages,
    hasMore: page > 0 && page < totalPages,
    loading,
    loadingMore,
    loadMore,
    reload,
  };
}
