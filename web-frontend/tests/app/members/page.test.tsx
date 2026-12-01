import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MembersPage from '@/app/members/page';
import { apiMock, apiError, paginated, routeGet } from '../../mocks/api';
import toast from '../../mocks/toast';
import { loginAs } from '../../utils/auth';

vi.mock('@/lib/api', () => import('../../mocks/api'));

const members = [
  { id: 'm1', email: 'alice@example.com', firstName: 'Alice', lastName: 'Admin', role: 'CHURCH_ADMIN', avatarUrl: null, phone: '555-0100', createdAt: '2026-01-01' },
  { id: 'm2', email: 'bob@example.com', firstName: 'Bob', lastName: 'Builder', role: 'MEMBER', avatarUrl: null, phone: null, createdAt: '2026-01-01' },
  { id: 'm3', email: 'carol@example.com', firstName: 'Carol', lastName: 'Leader', role: 'LEADER', avatarUrl: 'https://x/c.png', phone: null, createdAt: '2026-01-01' },
];

async function renderList() {
  loginAs('MEMBER');
  routeGet({ '/users/church-members': () => paginated(members) });
  render(<MembersPage />);
  await screen.findByText('Alice Admin');
}

describe('members directory page', () => {
  it('lists members from GET /users/church-members (paginated shape)', async () => {
    await renderList();
    expect(apiMock.get).toHaveBeenCalledWith('/users/church-members?limit=500');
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
    expect(screen.getByText('Bob Builder')).toBeInTheDocument();
    expect(screen.queryByText('Alice Admin')).not.toBeInTheDocument();
    expect(screen.queryByText('Carol Leader')).not.toBeInTheDocument();
  });

  it('filters by role and shows a no-match message', async () => {
    await renderList();
    await userEvent.selectOptions(screen.getByRole('combobox'), 'LEADER');
    expect(screen.getByText('Carol Leader')).toBeInTheDocument();
    expect(screen.queryByText('Bob Builder')).not.toBeInTheDocument();

    await userEvent.selectOptions(screen.getByRole('combobox'), 'PASTOR');
    expect(screen.getByText('No members match your filters')).toBeInTheDocument();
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
