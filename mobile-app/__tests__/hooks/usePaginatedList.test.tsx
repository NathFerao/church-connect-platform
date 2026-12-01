import { act, renderHook, waitFor } from '@testing-library/react-native';
import { buildListUrl, usePaginatedList } from '../../src/hooks/usePaginatedList';
import apiModule from '../../src/services/api';
import type { MockApi } from '../helpers/apiMock';
import { pageOf } from '../helpers/fixtures';

jest.mock('../../src/services/api', () => require('../helpers/apiMock'));
const api = apiModule as unknown as MockApi;

type Item = { id: string };
const items = (from: number, to: number): Item[] =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ id: `i${from + i}` }));

type PageResponse = ReturnType<typeof pageOf>;

/** A fake server with `total` items in pages of 20. */
function serveItems(total: number) {
  const totalPages = Math.ceil(total / 20);
  api.get.mockImplementation(async (url: string) => {
    const page = Number(/[?&]page=(\d+)/.exec(url)?.[1]);
    const from = (page - 1) * 20 + 1;
    return pageOf(items(from, Math.min(from + 19, total)), page, totalPages, total);
  });
}

/** A promise you resolve by hand, to hold a request in flight. */
function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

describe('buildListUrl', () => {
  it('puts limit and page first and drops empty params', () => {
    expect(buildListUrl('/events', 2, 20, { sortBy: 'startTime', sortOrder: 'asc', role: undefined, search: '' }))
      .toBe('/events?limit=20&page=2&sortBy=startTime&sortOrder=asc');
  });

  it('encodes param values', () => {
    expect(buildListUrl('/users/church-members', 1, 20, { search: 'a&b c' }))
      .toBe('/users/church-members?limit=20&page=1&search=a%26b%20c');
  });
});

describe('usePaginatedList', () => {
  it('loads the first page of 20 on mount', async () => {
    serveItems(45);
    const { result } = renderHook(() => usePaginatedList<Item>({ path: '/things' }));

    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(api.get).toHaveBeenCalledTimes(1);
    expect(api.get).toHaveBeenCalledWith('/things?limit=20&page=1');
    expect(result.current.items).toHaveLength(20);
    expect(result.current).toMatchObject({ page: 1, totalPages: 3, total: 45, hasMore: true });
  });

  it('appends the next page on loadMore and stops after the last page', async () => {
    serveItems(45);
    const { result } = renderHook(() => usePaginatedList<Item>({ path: '/things' }));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(() => result.current.loadMore());
    expect(api.get).toHaveBeenLastCalledWith('/things?limit=20&page=2');
    expect(result.current.items.map((i) => i.id).slice(18, 22)).toEqual(['i19', 'i20', 'i21', 'i22']);
    expect(result.current.items).toHaveLength(40);

    await act(() => result.current.loadMore());
    expect(api.get).toHaveBeenLastCalledWith('/things?limit=20&page=3');
    expect(result.current.items).toHaveLength(45);
    expect(result.current.hasMore).toBe(false);

    await act(() => result.current.loadMore());
    await act(() => result.current.loadMore());
    expect(api.get).toHaveBeenCalledTimes(3); // no page 4
  });

  it('does not fetch more when there is only one page', async () => {
    serveItems(5);
    const { result } = renderHook(() => usePaginatedList<Item>({ path: '/things' }));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(() => result.current.loadMore());
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it('ignores loadMore while a request is in flight (no duplicate fetches)', async () => {
    serveItems(60);
    const { result } = renderHook(() => usePaginatedList<Item>({ path: '/things' }));
    await waitFor(() => expect(result.current.loading).toBe(false));

    const page2 = deferred<PageResponse>();
    api.get.mockImplementationOnce(() => page2.promise);

    let first!: Promise<void>;
    act(() => {
      first = result.current.loadMore();
      result.current.loadMore();
      result.current.loadMore();
    });
    expect(result.current.loadingMore).toBe(true);
    expect(api.get).toHaveBeenCalledTimes(2); // page 1 + a single page 2

    await act(async () => {
      page2.resolve(pageOf(items(21, 40), 2, 3, 60));
      await first;
    });
    expect(result.current.loadingMore).toBe(false);
    expect(result.current.items).toHaveLength(40);
    expect(api.get.mock.calls.map((c) => c[0])).toEqual(['/things?limit=20&page=1', '/things?limit=20&page=2']);
  });

  it('ignores loadMore before the first page has arrived', async () => {
    const page1 = deferred<PageResponse>();
    api.get.mockImplementationOnce(() => page1.promise);
    const { result } = renderHook(() => usePaginatedList<Item>({ path: '/things' }));

    await act(() => result.current.loadMore());
    expect(api.get).toHaveBeenCalledTimes(1);

    await act(async () => { page1.resolve(pageOf(items(1, 20), 1, 2, 40)); });
    expect(result.current.items).toHaveLength(20);
  });

  it('refresh goes back to page 1 and replaces the items', async () => {
    serveItems(45);
    const { result } = renderHook(() => usePaginatedList<Item>({ path: '/things' }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(() => result.current.loadMore());
    expect(result.current.items).toHaveLength(40);

    await act(() => result.current.refresh());
    expect(api.get).toHaveBeenLastCalledWith('/things?limit=20&page=1');
    expect(result.current.items).toHaveLength(20);
    expect(result.current).toMatchObject({ page: 1, refreshing: false, hasMore: true });

    // Paging carries on from page 1 again.
    await act(() => result.current.loadMore());
    expect(api.get).toHaveBeenLastCalledWith('/things?limit=20&page=2');
  });

  it('a double pull-to-refresh sends one request', async () => {
    serveItems(10);
    const { result } = renderHook(() => usePaginatedList<Item>({ path: '/things' }));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await Promise.all([result.current.refresh(), result.current.refresh()]);
    });
    expect(api.get).toHaveBeenCalledTimes(2); // mount + one refresh
  });

  it('a refresh drops a next-page response that arrives after it', async () => {
    serveItems(60);
    const { result } = renderHook(() => usePaginatedList<Item>({ path: '/things' }));
    await waitFor(() => expect(result.current.loading).toBe(false));

    const slowPage2 = deferred<PageResponse>();
    api.get.mockImplementationOnce(() => slowPage2.promise);
    let more!: Promise<void>;
    act(() => { more = result.current.loadMore(); });

    await act(() => result.current.refresh());
    await act(async () => {
      slowPage2.resolve(pageOf(items(21, 40), 2, 3, 60));
      await more;
    });

    expect(result.current.items).toHaveLength(20);
    expect(result.current).toMatchObject({ page: 1, loadingMore: false });
  });

  it('drops duplicates when an item shifts onto the next page', async () => {
    api.get
      .mockResolvedValueOnce(pageOf(items(1, 20), 1, 2, 40))
      .mockResolvedValueOnce(pageOf(items(20, 39), 2, 2, 40));
    const { result } = renderHook(() => usePaginatedList<Item>({ path: '/things' }));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(() => result.current.loadMore());
    const ids = result.current.items.map((i) => i.id);
    expect(ids).toHaveLength(39);
    expect(new Set(ids).size).toBe(39);
  });

  it('reloads from page 1 with the new query when params change', async () => {
    serveItems(45);
    const { result, rerender } = renderHook(
      ({ role }: { role?: string }) => usePaginatedList<Item>({ path: '/things', params: { role } }),
      { initialProps: {} as { role?: string } }
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(() => result.current.loadMore());
    expect(result.current.items).toHaveLength(40);

    rerender({ role: 'PASTOR' });
    await waitFor(() => expect(api.get).toHaveBeenLastCalledWith('/things?limit=20&page=1&role=PASTOR'));
    await waitFor(() => expect(result.current.items).toHaveLength(20));
    expect(result.current.page).toBe(1);
  });

  it('keeps the items when a request fails and reports the error', async () => {
    const onError = jest.fn();
    serveItems(45);
    const { result } = renderHook(() => usePaginatedList<Item>({ path: '/things', onError }));
    await waitFor(() => expect(result.current.loading).toBe(false));

    api.get.mockRejectedValueOnce(new Error('offline'));
    await act(() => result.current.loadMore());
    expect(onError).toHaveBeenCalledWith(expect.any(Error));
    expect(result.current.items).toHaveLength(20);
    expect(result.current).toMatchObject({ page: 1, loadingMore: false, hasMore: true });

    // A later attempt can still fetch page 2.
    await act(() => result.current.loadMore());
    expect(result.current.items).toHaveLength(40);
  });

  it('lets callers update items in place without refetching', async () => {
    serveItems(3);
    const { result } = renderHook(() => usePaginatedList<Item & { done?: boolean }>({ path: '/things' }));
    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => result.current.setItems((prev) => prev.map((i) => (i.id === 'i2' ? { ...i, done: true } : i))));
    expect(result.current.items[1]).toEqual({ id: 'i2', done: true });
    expect(api.get).toHaveBeenCalledTimes(1);
  });
});
