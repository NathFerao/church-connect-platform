import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CreateChurchPage from '@/app/admin/churches/create/page';
import { apiMock, apiError, single } from '../../../mocks/api';
import toast from '../../../mocks/toast';
import { router } from '../../../mocks/next-navigation';
import { loginAs, type Role } from '../../../utils/auth';

vi.mock('@/lib/api', () => import('../../../mocks/api'));

const field = (name: string) => document.querySelector(`[name="${name}"]`) as HTMLInputElement;

describe('admin/churches/create page', () => {
  it.each<Role>(['MEMBER', 'CHURCH_ADMIN'])('redirects %s to /dashboard', async (role) => {
    loginAs(role);
    const { container } = render(<CreateChurchPage />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/dashboard'));
    expect(container).toBeEmptyDOMElement();
  });

  it('posts church + first admin to /churches/register and returns to the list', async () => {
    loginAs('SUPER_ADMIN');
    apiMock.post.mockReturnValue(single({}));
    render(<CreateChurchPage />);

    await userEvent.type(field('name'), 'New Life');
    await userEvent.type(field('city'), 'Austin');
    await userEvent.type(field('adminFirstName'), 'Ada');
    await userEvent.type(field('adminLastName'), 'Admin');
    await userEvent.type(field('adminEmail'), 'ada@newlife.org');
    await userEvent.type(field('adminPassword'), 'password123');
    await userEvent.click(screen.getByRole('button', { name: 'Create Church' }));

    expect(apiMock.post).toHaveBeenCalledWith('/churches/register', {
      name: 'New Life',
      description: '',
      email: '',
      phone: '',
      address: '',
      city: 'Austin',
      state: '',
      country: '',
      zipCode: '',
      adminEmail: 'ada@newlife.org',
      adminPassword: 'password123',
      adminFirstName: 'Ada',
      adminLastName: 'Admin',
    });
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/admin/churches'));
    expect(toast.success).toHaveBeenCalledWith('Church created successfully!');
  });

  it('shows the backend error and stays on the page', async () => {
    loginAs('SUPER_ADMIN');
    apiMock.post.mockImplementation(() => apiError(409, 'Slug already exists'));
    render(<CreateChurchPage />);

    await userEvent.type(field('name'), 'Dup');
    await userEvent.type(field('adminFirstName'), 'A');
    await userEvent.type(field('adminLastName'), 'B');
    await userEvent.type(field('adminEmail'), 'a@b.org');
    await userEvent.type(field('adminPassword'), 'password123');
    await userEvent.click(screen.getByRole('button', { name: 'Create Church' }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Slug already exists'));
    expect(router.push).not.toHaveBeenCalled();
  });
});
