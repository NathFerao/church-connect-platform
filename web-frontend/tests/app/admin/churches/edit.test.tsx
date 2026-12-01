import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import EditChurchPage from '@/app/admin/churches/[id]/edit/page';
import { apiMock, apiError, routeGet, single } from '../../../mocks/api';
import toast from '../../../mocks/toast';
import { router, setParams } from '../../../mocks/next-navigation';
import { loginAs, type Role } from '../../../utils/auth';

vi.mock('@/lib/api', () => import('../../../mocks/api'));

const field = (name: string) =>
  document.querySelector(`input[name="${name}"]:not([type="color"]), textarea[name="${name}"]`) as HTMLInputElement;

const church = {
  id: 'c7',
  name: 'Grace',
  description: null,
  email: 'g@grace.org',
  phone: null,
  address: null,
  city: 'Springfield',
  state: 'IL',
  country: null,
  zipCode: null,
  primaryColor: '#123456',
  secondaryColor: null,
};

describe('admin/churches/[id]/edit page', () => {
  it.each<Role>(['MEMBER', 'CHURCH_ADMIN'])('redirects %s to /dashboard', async (role) => {
    loginAs(role);
    setParams({ id: 'c7' });
    render(<EditChurchPage />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/dashboard'));
    expect(apiMock.get).not.toHaveBeenCalled();
  });

  it('loads GET /churches/:id (nulls become empty / default colours) and saves with PUT', async () => {
    loginAs('SUPER_ADMIN');
    setParams({ id: 'c7' });
    routeGet({ '/churches/c7': () => single(church) });
    apiMock.put.mockReturnValue(single({}));
    render(<EditChurchPage />);

    expect(await screen.findByRole('heading', { name: 'Edit Church' })).toBeInTheDocument();
    expect(field('name')).toHaveValue('Grace');
    expect(field('secondaryColor')).toHaveValue('#10B981');

    await userEvent.clear(field('name'));
    await userEvent.type(field('name'), 'Grace Renamed');
    fireEvent.change(field('primaryColor'), { target: { value: '#abcdef' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    expect(apiMock.put).toHaveBeenCalledWith('/churches/c7', {
      name: 'Grace Renamed',
      description: '',
      email: 'g@grace.org',
      phone: '',
      address: '',
      city: 'Springfield',
      state: 'IL',
      country: '',
      zipCode: '',
      primaryColor: '#abcdef',
      secondaryColor: '#10B981',
    });
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/admin/churches'));
    expect(toast.success).toHaveBeenCalledWith('Church updated successfully!');
  });

  it('returns to the list when the church cannot be loaded', async () => {
    loginAs('SUPER_ADMIN');
    setParams({ id: 'missing' });
    apiMock.get.mockImplementation(() => apiError(404, 'Church not found'));
    render(<EditChurchPage />);

    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/admin/churches'));
    expect(toast.error).toHaveBeenCalledWith('Church not found');
  });
});
