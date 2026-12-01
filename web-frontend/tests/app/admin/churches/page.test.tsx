import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ChurchesPage from '@/app/admin/churches/page';
import { apiMock, single, routeGet } from '../../../mocks/api';
import toast from '../../../mocks/toast';
import { router } from '../../../mocks/next-navigation';
import { loginAs, type Role } from '../../../utils/auth';

vi.mock('@/lib/api', () => import('../../../mocks/api'));

// GET /churches is NOT paginated: the backend returns successResponse(array)
// (backend/src/controllers/church.controller.ts:18), so the page reads data.data.
const churches = [
  { id: 'c1', name: 'Grace Community Church', slug: 'grace', city: 'Springfield', state: 'IL', email: 'office@grace.org', createdAt: '2026-01-01', _count: { users: 25 } },
  { id: 'c2', name: 'Hope Chapel', slug: 'hope', city: '', state: '', email: '', createdAt: '2026-02-01', _count: { users: 0 } },
];

describe('admin/churches page', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each<Role>(['MEMBER', 'PASTOR', 'CHURCH_ADMIN'])('redirects %s to /dashboard', async (role) => {
    loginAs(role);
    const { container } = render(<ChurchesPage />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/dashboard'));
    expect(container).toBeEmptyDOMElement();
    expect(apiMock.get).not.toHaveBeenCalled();
  });

  it('lists churches for SUPER_ADMIN', async () => {
    loginAs('SUPER_ADMIN');
    routeGet({ '/churches': () => single(churches) });
    render(<ChurchesPage />);

    expect(await screen.findByText('Grace Community Church')).toBeInTheDocument();
    expect(screen.getByText('Hope Chapel')).toBeInTheDocument();
    expect(screen.getByText('Springfield, IL')).toBeInTheDocument();
    expect(screen.getByText('25 members')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Add Church/ })).toHaveAttribute('href', '/admin/churches/create');
  });

  it('shows the empty state', async () => {
    loginAs('SUPER_ADMIN');
    routeGet({ '/churches': () => single([]) });
    render(<ChurchesPage />);
    expect(await screen.findByText('No churches yet')).toBeInTheDocument();
  });

  it('edit button navigates to /admin/churches/:id/edit', async () => {
    loginAs('SUPER_ADMIN');
    routeGet({ '/churches': () => single(churches) });
    render(<ChurchesPage />);
    await screen.findByText('Grace Community Church');
    await userEvent.click(screen.getAllByTitle('Edit')[0]);
    expect(router.push).toHaveBeenCalledWith('/admin/churches/c1/edit');
  });

  it('deletes after confirm with DELETE /churches/:id', async () => {
    loginAs('SUPER_ADMIN');
    routeGet({ '/churches': () => single(churches) });
    apiMock.delete.mockReturnValue(single(null));
    const confirm = vi.fn(() => true);
    vi.stubGlobal('confirm', confirm);
    render(<ChurchesPage />);

    await screen.findByText('Hope Chapel');
    await userEvent.click(screen.getAllByTitle('Delete')[1]);

    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('"Hope Chapel"'));
    expect(apiMock.delete).toHaveBeenCalledWith('/churches/c2');
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Church deleted successfully'));
  });

  it('does not delete when confirm is cancelled', async () => {
    loginAs('SUPER_ADMIN');
    routeGet({ '/churches': () => single(churches) });
    vi.stubGlobal('confirm', vi.fn(() => false));
    render(<ChurchesPage />);

    await screen.findByText('Hope Chapel');
    await userEvent.click(screen.getAllByTitle('Delete')[0]);
    expect(apiMock.delete).not.toHaveBeenCalled();
  });
});
