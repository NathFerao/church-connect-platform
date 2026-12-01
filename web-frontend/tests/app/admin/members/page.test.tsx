import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ManageMembersPage from '@/app/admin/members/page';
import { apiMock, apiError, paginated, routeGet, single } from '../../../mocks/api';
import toast from '../../../mocks/toast';
import { router } from '../../../mocks/next-navigation';
import { loginAs, type Role } from '../../../utils/auth';

vi.mock('@/lib/api', () => import('../../../mocks/api'));

const members = [
  { id: 'm1', email: 'bob@example.com', firstName: 'Bob', lastName: 'Builder', role: 'MEMBER', isActive: true, createdAt: '2026-01-01' },
  { id: 'm2', email: 'liz@example.com', firstName: 'Liz', lastName: 'Lead', role: 'LEADER', isActive: false, createdAt: '2026-01-01' },
];

async function renderAs(role: Role = 'CHURCH_ADMIN') {
  loginAs(role);
  routeGet({ '/users/church-members': () => paginated(members) });
  render(<ManageMembersPage />);
  await screen.findByText('Bob Builder');
}

// The AppShell header also shows the logged-in user's name, so match the row heading.
const row = (name: string) => screen.getByText(name, { selector: 'h4' }).closest('.justify-between') as HTMLElement;

describe('admin/members page — access', () => {
  it.each<Role>(['MEMBER', 'LEADER', 'PASTOR'])('redirects %s to /dashboard and renders nothing', async (role) => {
    loginAs(role);
    const { container } = render(<ManageMembersPage />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/dashboard'));
    expect(container).toBeEmptyDOMElement();
    expect(apiMock.get).not.toHaveBeenCalled();
  });

  it.each<Role>(['CHURCH_ADMIN', 'SUPER_ADMIN'])('lets %s in and lists members from the paginated response', async (role) => {
    await renderAs(role);
    expect(apiMock.get).toHaveBeenCalledWith('/users/church-members?page=1&limit=20');
    expect(apiMock.get).toHaveBeenCalledWith('/users/church-members?role=CHURCH_ADMIN&limit=200');
    expect(screen.getByText('Liz Lead')).toBeInTheDocument();
    expect(screen.getByText('bob@example.com')).toBeInTheDocument();
    expect(within(row('Bob Builder')).getByRole('button', { name: 'Active' })).toBeInTheDocument();
    expect(within(row('Liz Lead')).getByRole('button', { name: 'Inactive' })).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
  });
});

describe('admin/members page — actions', () => {
  it('creates a member with POST /users/create-member', async () => {
    await renderAs();
    apiMock.post.mockReturnValue(single({}));

    await userEvent.click(screen.getByRole('button', { name: /Create New Member/ }));
    const form = screen.getByText('Create New Member Account').closest('form') as HTMLElement;
    const [first, last, email] = within(form).getAllByRole('textbox');
    await userEvent.type(first, 'New');
    await userEvent.type(last, 'Person');
    await userEvent.type(email, 'new@example.com');
    await userEvent.selectOptions(within(form).getByRole('combobox'), 'PASTOR');
    await userEvent.type(within(form).getByPlaceholderText('Min 8 characters'), 'Password1!');
    await userEvent.click(within(form).getByRole('button', { name: 'Create Member Account' }));

    expect(apiMock.post).toHaveBeenCalledWith('/users/create-member', {
      firstName: 'New',
      lastName: 'Person',
      email: 'new@example.com',
      password: 'Password1!',
      role: 'PASTOR',
    });
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith('Member account created! Share the credentials with them.')
    );
  });

  it('"Generate Strong Password" fills a 12 character password', async () => {
    await renderAs();
    await userEvent.click(screen.getByRole('button', { name: /Create New Member/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Generate Strong Password' }));
    expect((screen.getByPlaceholderText('Min 8 characters') as HTMLInputElement).value).toHaveLength(12);
  });

  it('assigns an existing user with POST /users/assign-to-church (email sent as typed)', async () => {
    await renderAs();
    apiMock.post.mockReturnValue(single({}));

    await userEvent.click(screen.getByRole('button', { name: 'Assign Existing User' }));
    await userEvent.type(screen.getByPlaceholderText('user@example.com'), 'First.Last@Gmail.com');
    await userEvent.selectOptions(screen.getByRole('combobox'), 'LEADER');
    await userEvent.click(screen.getByRole('button', { name: 'Assign User' }));

    expect(apiMock.post).toHaveBeenCalledWith('/users/assign-to-church', {
      email: 'First.Last@Gmail.com',
      role: 'LEADER',
    });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('User assigned to church successfully!'));
  });

  it('shows the backend error when assigning fails', async () => {
    await renderAs();
    apiMock.post.mockImplementation(() => apiError(404, 'User not found'));
    await userEvent.click(screen.getByRole('button', { name: 'Assign Existing User' }));
    await userEvent.type(screen.getByPlaceholderText('user@example.com'), 'x@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Assign User' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('User not found'));
  });

  it('changes a role with PATCH /users/:id/role and updates the badge', async () => {
    await renderAs();
    apiMock.patch.mockReturnValue(single({}));

    await userEvent.click(within(row('Bob Builder')).getByTitle('Click to change role'));
    await userEvent.click(within(row('Bob Builder')).getByRole('button', { name: 'CHURCH_ADMIN' }));

    expect(apiMock.patch).toHaveBeenCalledWith('/users/m1/role', { role: 'CHURCH_ADMIN' });
    await waitFor(() =>
      expect(within(row('Bob Builder')).getByTitle('Click to change role')).toHaveTextContent('CHURCH_ADMIN')
    );
  });

  it('only offers MEMBER/LEADER/PASTOR/CHURCH_ADMIN in the role menu (never SUPER_ADMIN)', async () => {
    await renderAs();
    await userEvent.click(within(row('Bob Builder')).getByTitle('Click to change role'));
    const options = within(row('Bob Builder'))
      .getAllByRole('button')
      .map((b) => b.textContent?.replace('✓', '').trim())
      .filter((t) => t && /^[A-Z_]+$/.test(t));
    expect(options).toEqual(['MEMBER', 'MEMBER', 'LEADER', 'PASTOR', 'CHURCH_ADMIN']); // badge + 4 options
  });

  it('toggles active status with PATCH /users/:id/status', async () => {
    await renderAs();
    apiMock.patch.mockReturnValue(single({}));
    await userEvent.click(within(row('Bob Builder')).getByRole('button', { name: 'Active' }));
    expect(apiMock.patch).toHaveBeenCalledWith('/users/m1/status', { isActive: false });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Member deactivated'));

    await userEvent.click(within(row('Liz Lead')).getByRole('button', { name: 'Inactive' }));
    expect(apiMock.patch).toHaveBeenCalledWith('/users/m2/status', { isActive: true });
  });

});

describe('[#7] admins changing their own role/status', () => {
  // loginAs() gives the logged-in user id "user-1", name "Jane Doe".
  const self = { id: 'user-1', email: 'jane@example.com', firstName: 'Jane', lastName: 'Doe', role: 'CHURCH_ADMIN', isActive: true, createdAt: '2026-01-01' };
  const otherAdmin = { id: 'm9', email: 'oscar@example.com', firstName: 'Oscar', lastName: 'Other', role: 'CHURCH_ADMIN', isActive: true, createdAt: '2026-01-01' };

  async function renderWith(list: typeof members) {
    loginAs('CHURCH_ADMIN');
    routeGet({ '/users/church-members': () => paginated(list) });
    apiMock.patch.mockReturnValue(single({}));
    render(<ManageMembersPage />);
    await screen.findByText('Jane Doe', { selector: 'h4' });
  }

  /** "Cannot be used" = not rendered, or rendered but disabled. */
  const expectUnusable = (el: HTMLElement | null) => {
    if (el) expect(el).toBeDisabled();
  };

  it('[#7] the only CHURCH_ADMIN cannot use their own role menu or deactivate toggle', async () => {
    await renderWith([self, ...members]);
    const own = row('Jane Doe');

    expectUnusable(within(own).queryByTitle('Click to change role'));
    expectUnusable(within(own).queryByRole('button', { name: 'Active' }));
    expect(apiMock.patch).not.toHaveBeenCalled();
  });

  it('[#7] other users\' rows stay usable when the admin is the only CHURCH_ADMIN', async () => {
    await renderWith([self, ...members]);

    await userEvent.click(within(row('Bob Builder')).getByTitle('Click to change role'));
    await userEvent.click(within(row('Bob Builder')).getByRole('button', { name: 'LEADER' }));
    expect(apiMock.patch).toHaveBeenCalledWith('/users/m1/role', { role: 'LEADER' });

    await userEvent.click(within(row('Bob Builder')).getByRole('button', { name: 'Active' }));
    expect(apiMock.patch).toHaveBeenCalledWith('/users/m1/status', { isActive: false });
  });

  it('[#7] with another CHURCH_ADMIN present, the admin can demote themselves', async () => {
    await renderWith([self, otherAdmin, ...members]);

    await userEvent.click(within(row('Jane Doe')).getByTitle('Click to change role'));
    await userEvent.click(within(row('Jane Doe')).getByRole('button', { name: 'MEMBER' }));
    expect(apiMock.patch).toHaveBeenCalledWith('/users/user-1/role', { role: 'MEMBER' });
  });

  it('[#7] with another CHURCH_ADMIN present, the admin can deactivate themselves', async () => {
    await renderWith([self, otherAdmin, ...members]);

    await userEvent.click(within(row('Jane Doe')).getByRole('button', { name: 'Active' }));
    expect(apiMock.patch).toHaveBeenCalledWith('/users/user-1/status', { isActive: false });
  });
});
