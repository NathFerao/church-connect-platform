import { describe, expect, it, vi } from 'vitest';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { buildListUrl, usePaginatedList } from '@/lib/hooks/usePaginatedList';
import LoadMore from '@/components/list/LoadMore';
import { apiError, apiMock, paginatedPage, queryOf, routeGet } from '../../mocks/api';
import toast from '../../mocks/toast';

vi.mock('@/lib/api', () => import('../../mocks/api'));

interface Row {
  id: string;
  name: string;
}

const rows: Row[] = Array.from({ length: 45 }, (_, i) => ({ id: `r${i}`, name: `Row ${i}` }));

/** A fake /things endpoint over `rows`, paged by ?page and ?limit. */
function serveRows(source: Row[] = rows) {
  routeGet({
    '/things': (url) => {
      const q = queryOf(url);
      const page = Number(q.get('page'));
      const limit = Number(q.get('limit'));
      return paginatedPage(source.slice((page - 1) * limit, page * limit), { page, limit, total: source.length });
    },
  });
}

/** A promise the test resolves by hand, to hold a request in flight. */
function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

const getUrls = () => apiMock.get.mock.calls.map(([url]) => url as string);

describe('buildListUrl', () => {
  it('puts page and limit first and drops empty params', () => {
    expect(buildListUrl('/x', 2, 20, { sortBy: 'createdAt', search: '', role: undefined, q: null })).toBe(
      '/x?page=2&limit=20&sortBy=createdAt'
    );
  });
});

describe('usePaginatedList', () => {
  it('loads the first page of 20 with the given params', async () => {
    serveRows();
    const { result } = renderHook(() =>
      usePaginatedList<Row>('/things', { params: { sortBy: 'createdAt', sortOrder: 'desc' } })
    );

    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(getUrls()).toEqual(['/things?page=1&limit=20&sortBy=createdAt&sortOrder=desc']);
    expect(result.current.items.map((r) => r.id)).toEqual(rows.slice(0, 20).map((r) => r.id));
    expect(result.current.total).toBe(45);
    expect(result.current.page).toBe(1);
    expect(result.current.totalPages).toBe(3);
    expect(result.current.hasMore).toBe(true);
  });

  it('loadMore appends page 2 after page 1', async () => {
    serveRows();
    const { result } = renderHook(() => usePaginatedList<Row>('/things'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(() => result.current.loadMore());

    expect(apiMock.get).toHaveBeenLastCalledWith('/things?page=2&limit=20');
    expect(result.current.items).toHaveLength(40);
    expect(result.current.items[20].id).toBe('r20');
    expect(result.current.page).toBe(2);
    expect(result.current.hasMore).toBe(true);
  });

  it('stops at the last page: hasMore turns false and further loadMore calls do nothing', async () => {
    serveRows();
    const { result } = renderHook(() => usePaginatedList<Row>('/things'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(() => result.current.loadMore());
    await act(() => result.current.loadMore());
    expect(result.current.items).toHaveLength(45);
    expect(result.current.hasMore).toBe(false);

    await act(() => result.current.loadMore());
    expect(apiMock.get).toHaveBeenCalledTimes(3);
  });

  it('a second loadMore while one is in flight sends no duplicate request', async () => {
    serveRows();
    const { result } = renderHook(() => usePaginatedList<Row>('/things'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    const pending = deferred<unknown>();
    apiMock.get.mockImplementationOnce(() => pending.promise);

    let first!: Promise<void>;
    let second!: Promise<void>;
    act(() => {
      first = result.current.loadMore();
      second = result.current.loadMore();
    });
    expect(result.current.loadingMore).toBe(true);

    await act(async () => {
      pending.resolve({
        data: { success: true, data: { data: rows.slice(20, 40), pagination: { page: 2, limit: 20, total: 45, totalPages: 3 } } },
      });
      await Promise.all([first, second]);
    });

    expect(getUrls().filter((u) => u.includes('page=2'))).toHaveLength(1);
    expect(result.current.items).toHaveLength(40);
    expect(result.current.loadingMore).toBe(false);
  });

  it('reload goes back to page 1 and replaces the accumulated items', async () => {
    serveRows();
    const { result } = renderHook(() => usePaginatedList<Row>('/things'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(() => result.current.loadMore());
    expect(result.current.items).toHaveLength(40);

    await act(() => result.current.reload());

    expect(apiMock.get).toHaveBeenLastCalledWith('/things?page=1&limit=20');
    expect(result.current.items).toHaveLength(20);
    expect(result.current.page).toBe(1);
  });

  it('changing params resets to page 1 and ignores a late response for the old params', async () => {
    serveRows();
    const { result, rerender } = renderHook(({ role }) => usePaginatedList<Row>('/things', { params: { role } }), {
      initialProps: { role: undefined as string | undefined },
    });
    await waitFor(() => expect(result.current.loading).toBe(false));

    // Hold page 2 of the old query in flight, then switch params.
    const stale = deferred<unknown>();
    apiMock.get.mockImplementationOnce(() => stale.promise);
    let staleLoad!: Promise<void>;
    act(() => {
      staleLoad = result.current.loadMore();
    });

    serveRows(rows.slice(0, 3));
    rerender({ role: 'LEADER' });
    await waitFor(() => expect(result.current.total).toBe(3));
    expect(apiMock.get).toHaveBeenLastCalledWith('/things?page=1&limit=20&role=LEADER');

    await act(async () => {
      stale.resolve({
        data: { success: true, data: { data: rows.slice(20, 40), pagination: { page: 2, limit: 20, total: 45, totalPages: 3 } } },
      });
      await staleLoad;
    });
    expect(result.current.items.map((r) => r.id)).toEqual(['r0', 'r1', 'r2']);
    expect(result.current.hasMore).toBe(false);
  });

  it('setItems updates loaded rows in place', async () => {
    serveRows();
    const { result } = renderHook(() => usePaginatedList<Row>('/things'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(() => result.current.loadMore());

    act(() => result.current.setItems((list) => list.map((r) => (r.id === 'r25' ? { ...r, name: 'Changed' } : r))));
    expect(result.current.items.find((r) => r.id === 'r25')?.name).toBe('Changed');
    expect(result.current.items).toHaveLength(40);
  });

  it('skips rows already loaded when pages shift', async () => {
    routeGet({
      '/things': (url) =>
        queryOf(url).get('page') === '1'
          ? paginatedPage(rows.slice(0, 20), { total: 41 })
          : paginatedPage(rows.slice(19, 39), { page: 2, total: 41 }),
    });
    const { result } = renderHook(() => usePaginatedList<Row>('/things'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(() => result.current.loadMore());
    expect(result.current.items).toHaveLength(39);
    expect(new Set(result.current.items.map((r) => r.id)).size).toBe(39);
  });

  it('does not fetch while disabled', async () => {
    serveRows();
    renderHook(() => usePaginatedList<Row>('/things', { enabled: false }));
    await new Promise((r) => setTimeout(r, 0));
    expect(apiMock.get).not.toHaveBeenCalled();
  });

  it('toasts the error message when a page fails', async () => {
    apiMock.get.mockImplementation(() => apiError(500, 'down'));
    const { result } = renderHook(() => usePaginatedList<Row>('/things', { errorMessage: 'Failed to load things' }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(toast.error).toHaveBeenCalledWith('Failed to load things');
    expect(result.current.items).toEqual([]);
  });
});

/** The hook wired to the shared footer, as the list pages do. */
function Harness() {
  const list = usePaginatedList<Row>('/things');
  return (
    <div>
      <ul>
        {list.items.map((r) => (
          <li key={r.id}>{r.name}</li>
        ))}
      </ul>
      <LoadMore
        shown={list.items.length}
        total={list.total}
        hasMore={list.hasMore}
        loadingMore={list.loadingMore}
        onLoadMore={list.loadMore}
      />
    </div>
  );
}

describe('LoadMore with usePaginatedList', () => {
  it('shows "Showing X of Y", appends on click and disappears on the last page', async () => {
    serveRows();
    render(<Harness />);
    expect(await screen.findByText('Showing 20 of 45')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('Showing 40 of 45')).toBeInTheDocument();
    expect(screen.getByText('Row 39')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('Showing 45 of 45')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('disables the button with a loading label while a page loads, and a double click sends one request', async () => {
    serveRows();
    render(<Harness />);
    await screen.findByText('Showing 20 of 45');

    const pending = deferred<unknown>();
    apiMock.get.mockImplementationOnce(() => pending.promise);
    await userEvent.dblClick(screen.getByRole('button', { name: 'Load more' }));

    const busy = screen.getByRole('button', { name: /Loading/ });
    expect(busy).toBeDisabled();
    expect(busy).toHaveAttribute('aria-busy', 'true');

    await act(async () => {
      pending.resolve({
        data: { success: true, data: { data: rows.slice(20, 40), pagination: { page: 2, limit: 20, total: 45, totalPages: 3 } } },
      });
    });
    expect(await screen.findByText('Showing 40 of 45')).toBeInTheDocument();
    expect(getUrls().filter((u) => u.includes('page=2'))).toHaveLength(1);
  });

  it('shows no footer for an empty list', async () => {
    serveRows([]);
    render(<Harness />);
    await waitFor(() => expect(apiMock.get).toHaveBeenCalled());
    expect(screen.queryByText(/Showing/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });
});
