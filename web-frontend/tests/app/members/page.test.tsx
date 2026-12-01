import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MembersPage from '@/app/members/page';
import { apiMock, apiError, paginated, paginatedPage, queryOf, routeGet } from '../../mocks/api';
import toast from '../../mocks/toast';
import { loginAs } from '../../utils/auth';

vi.mock('@/lib/api', () => import('../../mocks/api'));

const members = [
  { id: 'm1', email: 'alice@example.com', firstName: 'Alice', lastName: 'Admin', role: 'CHURCH_ADMIN', avatarUrl: null, phone: '555-0100', createdAt: '2026-01-01' },
  { id: 'm2', email: 'bob@example.com', firstName: 'Bob', lastName: 'Builder', role: 'MEMBER', avatarUrl: null, phone: null, createdAt: '2026-01-01' },
  { id: 'm3', email: 'carol@example.com', firstName: 'Carol', lastName: 'Leader', role: 'LEADER', avatarUrl: 'https://x/c.png', phone: null, createdAt: '2026-01-01' },
];

/** Answers like the backend: `search` (first/last name, email, case-insensitive) and `role` filter server-side. */
function filterLikeBackend(url: string) {
  const q = queryOf(url);
  const search = q.get('search')?.toLowerCase();
  const role = q.get('role');
  return members.filter(
    (m) =>
      (!search || [m.firstName, m.lastName, m.email].some((v) => v.toLowerCase().includes(search))) &&
      (!role || m.role === role)
  );
}

async function renderList() {
  loginAs('MEMBER');
  routeGet({ '/users/church-members': (url) => paginated(filterLikeBackend(url)) });
  render(<MembersPage />);
  await screen.findByText('Alice Admin');
}

describe('members directory page', () => {
  it('lists members from GET /users/church-members (paginated shape)', async () => {
    await renderList();
    expect(apiMock.get).toHaveBeenCalledWith('/users/church-members?page=1&limit=20');
    expect(screen.getByText('3 members in your church')).toBeInTheDocument();
    expect(screen.getByText('Bob Builder')).toBeInTheDocument();
    expect(screen.getByText('bob@example.com')).toBeInTheDocument();
    expect(screen.getByText('555-0100')).toBeInTheDocument();
    expect(screen.getByText('Church Admin', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Carol Leader' })).toHaveAttribute('src', 'https://x/c.png');
  });

  it('filters by name/email search', async () => {
    await renderList();
    await userEvent.type(screen.getByPlaceholderText('Search by name or email...'), 'BOB@');
    await waitFor(() => expect(screen.queryByText('Alice Admin')).not.toBeInTheDocument());
    expect(screen.getByText('Bob Builder')).toBeInTheDocument();
    expect(screen.queryByText('Carol Leader')).not.toBeInTheDocument();
  });

  it('filters by role and shows a no-match message', async () => {
    await renderList();
    await userEvent.selectOptions(screen.getByRole('combobox'), 'LEADER');
    await waitFor(() => expect(screen.queryByText('Bob Builder')).not.toBeInTheDocument());
    expect(screen.getByText('Carol Leader')).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByRole('combobox'), 'PASTOR');
    expect(await screen.findByText('No members match your filters')).toBeInTheDocument();
  });

  it('shows the empty state and a toast on load failure', async () => {
    loginAs('MEMBER');
    apiMock.get.mockImplementation(() => apiError(500, 'x'));
    render(<MembersPage />);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Failed to load members'));
    expect(screen.getByText('No members found')).toBeInTheDocument();
  });

  it('is read-only: no create/admin controls for any role', async () => {
    await renderList();
    expect(screen.queryByRole('button', { name: /Create|Add|Assign|Delete/i })).not.toBeInTheDocument();
  });
});

describe('members directory page — server-side search, role and paging', () => {
  const getUrls = () => apiMock.get.mock.calls.map(([url]) => url as string);

  it('sends the search term as ?search= once, after a debounce', async () => {
    await renderList();
    await userEvent.type(screen.getByPlaceholderText('Search by name or email...'), 'bob');

    await waitFor(() =>
      expect(apiMock.get).toHaveBeenCalledWith('/users/church-members?page=1&limit=20&search=bob')
    );
    // Debounced: no request per keystroke.
    expect(getUrls().filter((u) => queryOf(u).has('search'))).toEqual([
      '/users/church-members?page=1&limit=20&search=bob',
    ]);
    expect(await screen.findByText('1 member matches your filters')).toBeInTheDocument();
  });

  it('sends the role as ?role= and omits it for "All Roles"', async () => {
    await renderList();
    await userEvent.selectOptions(screen.getByRole('combobox'), 'LEADER');
    await waitFor(() =>
      expect(apiMock.get).toHaveBeenCalledWith('/users/church-members?page=1&limit=20&role=LEADER')
    );

    apiMock.get.mockClear();
    await userEvent.selectOptions(screen.getByRole('combobox'), 'ALL');
    await waitFor(() => expect(apiMock.get).toHaveBeenCalledWith('/users/church-members?page=1&limit=20'));
  });

  it('combines search and role in one request', async () => {
    await renderList();
    await userEvent.selectOptions(screen.getByRole('combobox'), 'MEMBER');
    await userEvent.type(screen.getByPlaceholderText('Search by name or email...'), 'Bu');
    await waitFor(() =>
      expect(apiMock.get).toHaveBeenCalledWith('/users/church-members?page=1&limit=20&search=Bu&role=MEMBER')
    );
  });

  it('loads more pages and starts again at page 1 when the filter changes', async () => {
    loginAs('MEMBER');
    const many = Array.from({ length: 25 }, (_, i) => ({
      ...members[1],
      id: `x${i}`,
      firstName: `Person${i}`,
      lastName: 'Test',
      email: `p${i}@example.com`,
    }));
    routeGet({
      '/users/church-members': (url) => {
        const page = Number(queryOf(url).get('page'));
        const list = queryOf(url).get('role') ? many.slice(0, 2) : many;
        return paginatedPage(list.slice((page - 1) * 20, page * 20), { page, total: list.length });
      },
    });
    render(<MembersPage />);
    await screen.findByText('Person0 Test');
    expect(screen.getByText('Showing 20 of 25')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(apiMock.get).toHaveBeenCalledWith('/users/church-members?page=2&limit=20');
    expect(await screen.findByText('Person24 Test')).toBeInTheDocument();
    expect(screen.getByText('Showing 25 of 25')).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByRole('combobox'), 'MEMBER');
    await waitFor(() => expect(screen.queryByText('Person24 Test')).not.toBeInTheDocument());
    expect(apiMock.get).toHaveBeenLastCalledWith('/users/church-members?page=1&limit=20&role=MEMBER');
    expect(screen.getByText('Showing 2 of 2')).toBeInTheDocument();
  });
});
