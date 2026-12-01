import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ManageMembersPage from '@/app/admin/members/page';
import { apiMock, paginatedPage, queryOf, routeGet, single } from '../../../mocks/api';
import { loginAs } from '../../../utils/auth';

vi.mock('@/lib/api', () => import('../../../mocks/api'));

interface Member {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  isActive: boolean;
  createdAt: string;
}

// loginAs() gives the logged-in user id "user-1", name "Jane Doe".
const self: Member = { id: 'user-1', email: 'jane@example.com', firstName: 'Jane', lastName: 'Doe', role: 'CHURCH_ADMIN', isActive: true, createdAt: '2026-01-01' };
const otherAdmin: Member = { id: 'm9', email: 'oscar@example.com', firstName: 'Oscar', lastName: 'Other', role: 'CHURCH_ADMIN', isActive: true, createdAt: '2026-01-01' };
const fillers: Member[] = Array.from({ length: 24 }, (_, i) => ({
  id: `f${i}`,
  email: `f${i}@example.com`,
  firstName: `Filler${i}`,
  lastName: 'Member',
  role: 'MEMBER',
  isActive: true,
  createdAt: '2026-01-01',
}));

/** Pages through `all` by ?page; a ?role= request returns every member with that role. */
function serve(all: Member[]) {
  routeGet({
    '/users/church-members': (url) => {
      const q = queryOf(url);
      const role = q.get('role');
      if (role) return paginatedPage(all.filter((m) => m.role === role), { limit: 200 });
      const page = Number(q.get('page'));
      return paginatedPage(all.slice((page - 1) * 20, page * 20), { page, total: all.length });
    },
  });
}

async function renderWith(all: Member[]) {
  loginAs('CHURCH_ADMIN');
  serve(all);
  apiMock.patch.mockReturnValue(single({}));
  render(<ManageMembersPage />);
  await screen.findByText('Jane Doe', { selector: 'h4' });
}

const row = (name: string) => screen.getByText(name, { selector: 'h4' }).closest('.justify-between') as HTMLElement;

describe('admin/members page — paging and the last-active-admin rule', () => {
  it('counts active admins from the role=CHURCH_ADMIN query, not the loaded page', async () => {
    // Oscar (the other active admin) is on page 2 and not loaded.
    await renderWith([self, ...fillers, otherAdmin]);

    expect(apiMock.get).toHaveBeenCalledWith('/users/church-members?page=1&limit=20');
    expect(apiMock.get).toHaveBeenCalledWith('/users/church-members?role=CHURCH_ADMIN&limit=200');
    expect(screen.queryByText('Oscar Other', { selector: 'h4' })).not.toBeInTheDocument();
    expect(within(row('Jane Doe')).getByTitle('Click to change role')).toBeEnabled();
    expect(within(row('Jane Doe')).getByRole('button', { name: 'Active' })).toBeEnabled();
  });

  it('locks the only active admin when the other admins are inactive', async () => {
    await renderWith([self, ...fillers, { ...otherAdmin, isActive: false }]);
    expect(within(row('Jane Doe')).getByTitle('Click to change role')).toBeDisabled();
    expect(within(row('Jane Doe')).getByRole('button', { name: 'Active' })).toBeDisabled();
  });

  it('locks the remaining admin after the other admin (loaded via Load more) is demoted', async () => {
    await renderWith([self, ...fillers, otherAdmin]);
    expect(screen.getByText('Showing 20 of 26')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(apiMock.get).toHaveBeenCalledWith('/users/church-members?page=2&limit=20');
    await screen.findByText('Oscar Other', { selector: 'h4' });

    await userEvent.click(within(row('Oscar Other')).getByTitle('Click to change role'));
    await userEvent.click(within(row('Oscar Other')).getByRole('button', { name: 'MEMBER' }));
    expect(apiMock.patch).toHaveBeenCalledWith('/users/m9/role', { role: 'MEMBER' });

    await waitFor(() => expect(within(row('Jane Doe')).getByTitle('Click to change role')).toBeDisabled());
    expect(within(row('Jane Doe')).getByRole('button', { name: 'Active' })).toBeDisabled();
  });

  it('a status change on a page-2 member applies in place without reloading', async () => {
    await renderWith([self, ...fillers, otherAdmin]);
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    await screen.findByText('Filler23 Member', { selector: 'h4' });
    const getsBefore = apiMock.get.mock.calls.length;

    await userEvent.click(within(row('Filler23 Member')).getByRole('button', { name: 'Active' }));
    expect(apiMock.patch).toHaveBeenCalledWith('/users/f23/status', { isActive: false });
    expect(await within(row('Filler23 Member')).findByRole('button', { name: 'Inactive' })).toBeInTheDocument();
    expect(apiMock.get.mock.calls.length).toBe(getsBefore);
    expect(screen.getByText('Showing 26 of 26')).toBeInTheDocument();
  });

  it('creating a member reloads page 1 and the admin count', async () => {
    await renderWith([self, ...fillers, otherAdmin]);
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    await screen.findByText('Oscar Other', { selector: 'h4' });
    apiMock.get.mockClear();
    apiMock.post.mockReturnValue(single({}));

    await userEvent.click(screen.getByRole('button', { name: /Create New Member/ }));
    const form = screen.getByText('Create New Member Account').closest('form') as HTMLElement;
    const [first, last, email] = within(form).getAllByRole('textbox');
    await userEvent.type(first, 'New');
    await userEvent.type(last, 'Person');
    await userEvent.type(email, 'new@example.com');
    await userEvent.type(within(form).getByPlaceholderText('Min 8 characters'), 'Password1!');
    await userEvent.click(within(form).getByRole('button', { name: 'Create Member Account' }));

    await waitFor(() => expect(apiMock.get).toHaveBeenCalledWith('/users/church-members?page=1&limit=20'));
    expect(apiMock.get).toHaveBeenCalledWith('/users/church-members?role=CHURCH_ADMIN&limit=200');
    await waitFor(() => expect(screen.queryByText('Oscar Other', { selector: 'h4' })).not.toBeInTheDocument());
  });
});
