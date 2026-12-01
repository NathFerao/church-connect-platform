import { Dispatch, SetStateAction, useCallback, useEffect, useRef, useState } from 'react';
import api from '../services/api';

export const DEFAULT_PAGE_SIZE = 20;

type ParamValue = string | number | boolean | null | undefined;

export interface UsePaginatedListOptions<T> {
  /** Endpoint path without a query string, e.g. '/announcements'. */
  path: string;
  /** Extra query params. Empty/undefined values are left out. Changing them reloads from page 1. */
  params?: Record<string, ParamValue>;
  /** Items per page. Defaults to 20. */
  pageSize?: number;
  /** Identity used to drop duplicates when pages shift between requests. Defaults to `item.id`. */
  getKey?: (item: T) => string;
  /** Called when a request fails. Failures are otherwise silent and keep the current items. */
  onError?: (error: unknown) => void;
}

export interface PaginatedList<T> {
  items: T[];
  /** Update items in place (optimistic toggles, publish, etc.) without refetching. */
  setItems: Dispatch<SetStateAction<T[]>>;
  /** True until the first page has loaded (or failed). */
  loading: boolean;
  /** True while pull-to-refresh is running. */
  refreshing: boolean;
  /** True while a page-1 request is in flight (first load, refresh, reload, params change). */
  reloading: boolean;
  /** True while the next page is loading (show the footer spinner). */
  loadingMore: boolean;
  page: number;
  totalPages: number;
  /** pagination.total from the server for the current params. */
  total: number;
  hasMore: boolean;
  /** FlatList onEndReached: fetch the next page if there is one and nothing is in flight. */
  loadMore: () => Promise<void>;
  /** Pull-to-refresh: go back to page 1 and show the refresh indicator. */
  refresh: () => Promise<void>;
  /** Reload page 1 without the refresh indicator (e.g. after creating an item). */
  reload: () => Promise<void>;
}

export function buildListUrl(path: string, page: number, pageSize: number, params: Record<string, ParamValue> = {}) {
  const query = [`limit=${pageSize}`, `page=${page}`];
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    query.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  }
  return `${path}?${query.join('&')}`;
}

const defaultKey = (item: unknown) => String((item as { id?: unknown })?.id ?? '');

/**
 * Loads a paginated list endpoint ({ data: { data: [...], pagination } }) a page at a time.
 *
 * - Page 1 loads on mount and whenever `path`/`params` change; later pages append via loadMore().
 * - Only one request runs at a time per kind: loadMore() is ignored while anything is in flight,
 *   and a page-1 request supersedes an in-flight one (its late response is dropped).
 */
export function usePaginatedList<T>({
  path,
  params,
  pageSize = DEFAULT_PAGE_SIZE,
  getKey = defaultKey,
  onError,
}: UsePaginatedListOptions<T>): PaginatedList<T> {
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [total, setTotal] = useState(0);

  // Refs mirror state for the guards, so rapid repeated calls see the latest values.
  const pageRef = useRef(0);
  const totalPagesRef = useRef(0);
  const inFlightRef = useRef<{ id: number; kind: 'first' | 'more'; promise: Promise<void> } | null>(null);
  const requestIdRef = useRef(0);
  const mountedRef = useRef(true);

  const paramsKey = JSON.stringify(params ?? {});
  const latest = useRef({ path, params, pageSize, getKey, onError });
  latest.current = { path, params, pageSize, getKey, onError };

  const fetchPage = useCallback((pageNum: number, kind: 'first' | 'more'): Promise<void> => {
    const id = ++requestIdRef.current;
    const { path: p, params: q, pageSize: size } = latest.current;

    if (kind === 'first') {
      setReloading(true);
      setLoadingMore(false); // a page-1 request drops any next-page request still in flight
    } else {
      setLoadingMore(true);
    }

    const promise = (async () => {
      try {
        const { data } = await api.get(buildListUrl(p, pageNum, size, q ?? {}));
        if (!mountedRef.current || id !== requestIdRef.current) return; // superseded
        const body = data?.data;
        const list: T[] = Array.isArray(body?.data) ? body.data : Array.isArray(body) ? body : [];
        const pagination = body?.pagination;
        const current = Number(pagination?.page) || pageNum;
        // Without pagination info, treat the response as the whole list.
        const pages = Number.isFinite(Number(pagination?.totalPages)) ? Number(pagination.totalPages) : current;

        pageRef.current = current;
        totalPagesRef.current = pages;
        setPage(current);
        setTotalPages(pages);
        setTotal(Number.isFinite(Number(pagination?.total)) ? Number(pagination.total) : list.length);
        setItems((prev) => {
          if (kind === 'first') return list;
          const keyOf = latest.current.getKey;
          const seen = new Set(prev.map(keyOf));
          return [...prev, ...list.filter((item) => !seen.has(keyOf(item)))];
        });
      } catch (error) {
        if (mountedRef.current && id === requestIdRef.current) latest.current.onError?.(error);
      } finally {
        if (inFlightRef.current?.id === id) inFlightRef.current = null;
        if (mountedRef.current && id === requestIdRef.current) {
          setLoading(false);
          setReloading(false);
          setLoadingMore(false);
        }
      }
    })();

    inFlightRef.current = { id, kind, promise };
    return promise;
  }, []);

  const reload = useCallback(() => fetchPage(1, 'first'), [fetchPage]);

  const refresh = useCallback(async () => {
    // A page-1 request already running (e.g. a double pull) covers this refresh.
    const inFlight = inFlightRef.current;
    setRefreshing(true);
    try {
      await (inFlight?.kind === 'first' ? inFlight.promise : fetchPage(1, 'first'));
    } finally {
      if (mountedRef.current) setRefreshing(false);
    }
  }, [fetchPage]);

  const loadMore = useCallback(async () => {
    if (inFlightRef.current) return; // never stack requests
    if (pageRef.current < 1 || pageRef.current >= totalPagesRef.current) return; // nothing loaded yet, or last page
    await fetchPage(pageRef.current + 1, 'more');
  }, [fetchPage]);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  // First page on mount, and again from page 1 whenever the endpoint or its filters change.
  useEffect(() => {
    pageRef.current = 0;
    totalPagesRef.current = 0;
    inFlightRef.current = null; // the new page-1 request supersedes anything in flight
    fetchPage(1, 'first');
  }, [path, paramsKey, pageSize, fetchPage]);

  return {
    items, setItems, loading, refreshing, reloading, loadingMore,
    page, totalPages, total,
    hasMore: page > 0 && page < totalPages,
    loadMore, refresh, reload,
  };
}
