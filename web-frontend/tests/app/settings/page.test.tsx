import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SettingsPage from '@/app/settings/page';
import { useAuthStore } from '@/lib/stores/auth.store';
import { useThemeStore } from '@/lib/stores/theme.store';
import { apiMock, apiError, routeGet, single } from '../../mocks/api';
import toast from '../../mocks/toast';
import { loginAs, type Role } from '../../utils/auth';

vi.mock('@/lib/api', () => import('../../mocks/api'));

const churchSettings = {
  id: 'church-1',
  name: 'Grace Community Church',
  description: 'Welcome',
  email: 'office@grace.org',
  phone: '555',
  website: 'https://grace.org',
  address: '1 Main St',
  city: 'Springfield',
  state: 'IL',
  country: 'US',
  zipCode: '62701',
  primaryColor: '#112233',
  secondaryColor: '#445566',
  logoUrl: '/uploads/logo.png',
};

const byName = (name: string, type = 'text') =>
  document.querySelector(`input[name="${name}"][type="${type}"], input[name="${name}"]:not([type])`) as HTMLInputElement;

describe('settings page — profile tab (all roles)', () => {
  it.each<Role>(['MEMBER', 'LEADER', 'PASTOR'])('%s sees only "My Profile" and no church settings request', async (role) => {
    loginAs(role);
    render(<SettingsPage />);
    expect(await screen.findByRole('button', { name: 'My Profile' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Church Settings' })).not.toBeInTheDocument();
    expect(apiMock.get).not.toHaveBeenCalled();
  });

  it('prefills from the logged-in user and PUTs /users/profile without password fields', async () => {
    loginAs('MEMBER');
    apiMock.put.mockReturnValue(single({}));
    render(<SettingsPage />);

    const first = byName('firstName');
    expect(first).toHaveValue('Jane');
    expect(byName('email', 'email')).toHaveValue('jane@example.com');

    await userEvent.clear(first);
    await userEvent.type(first, 'Janet');
    await userEvent.click(screen.getByRole('button', { name: 'Save Profile' }));

    expect(apiMock.put).toHaveBeenCalledWith('/users/profile', {
      firstName: 'Janet',
      lastName: 'Doe',
      email: 'jane@example.com',
    });
    await waitFor(() => expect(useAuthStore.getState().user?.firstName).toBe('Janet'));
    expect(toast.success).toHaveBeenCalledWith('Profile updated!');
  });

  it('includes currentPassword/newPassword when changing password', async () => {
    loginAs('MEMBER');
    apiMock.put.mockReturnValue(single({}));
    render(<SettingsPage />);

    await userEvent.type(byName('currentPassword', 'password'), 'oldpass12');
    await userEvent.type(byName('newPassword', 'password'), 'newpass123');
    await userEvent.type(byName('confirmPassword', 'password'), 'newpass123');
    await userEvent.click(screen.getByRole('button', { name: 'Save Profile' }));

    expect(apiMock.put).toHaveBeenCalledWith('/users/profile', {
      firstName: 'Jane',
      lastName: 'Doe',
      email: 'jane@example.com',
      currentPassword: 'oldpass12',
      newPassword: 'newpass123',
    });
    await waitFor(() => expect(byName('newPassword', 'password')).toHaveValue(''));
  });

  it('blocks mismatched new passwords', async () => {
    loginAs('MEMBER');
    render(<SettingsPage />);
    await userEvent.type(byName('newPassword', 'password'), 'newpass123');
    await userEvent.type(byName('confirmPassword', 'password'), 'other12345');
    await userEvent.click(screen.getByRole('button', { name: 'Save Profile' }));

    expect(toast.error).toHaveBeenCalledWith('Passwords do not match');
    expect(apiMock.put).not.toHaveBeenCalled();
  });

  it('shows the backend error on profile save failure', async () => {
    loginAs('MEMBER');
    apiMock.put.mockImplementation(() => apiError(400, 'Current password is incorrect'));
    render(<SettingsPage />);
    await userEvent.click(screen.getByRole('button', { name: 'Save Profile' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Current password is incorrect'));
    expect(useAuthStore.getState().user?.firstName).toBe('Jane');
  });
});

describe('settings page — church tab (admins)', () => {
  it.each<Role>(['CHURCH_ADMIN', 'SUPER_ADMIN'])('%s loads GET /churches/settings and sees the Church Settings tab', async (role) => {
    loginAs(role);
    routeGet({ '/churches/settings': () => single(churchSettings) });
    render(<SettingsPage />);

    await userEvent.click(await screen.findByRole('button', { name: 'Church Settings' }));
    expect(apiMock.get).toHaveBeenCalledWith('/churches/settings');
    expect(byName('name')).toHaveValue('Grace Community Church');
    expect(byName('primaryColor')).toHaveValue('#112233');
    expect(byName('secondaryColor')).toHaveValue('#445566');
  });

  it('saves colours with PUT /churches/settings, then refreshes the auth store church and theme', async () => {
    loginAs('CHURCH_ADMIN');
    const updated = { ...churchSettings, primaryColor: '#ff0000', secondaryColor: '#00ff00', logoUrl: '/uploads/new.png' };
    routeGet({
      '/churches/settings': () => single(churchSettings),
      '/auth/profile': () => single({ id: 'user-1', church: updated }),
    });
    apiMock.put.mockReturnValue(single(updated));
    render(<SettingsPage />);

    await userEvent.click(await screen.findByRole('button', { name: 'Church Settings' }));
    fireEvent.change(byName('primaryColor'), { target: { value: '#ff0000' } });
    fireEvent.change(byName('secondaryColor'), { target: { value: '#00ff00' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save Church Settings' }));

    expect(apiMock.put).toHaveBeenCalledWith(
      '/churches/settings',
      expect.objectContaining({
        name: 'Grace Community Church',
        primaryColor: '#ff0000',
        secondaryColor: '#00ff00',
        logoUrl: '/uploads/logo.png',
      })
    );
    await waitFor(() =>
      expect(useAuthStore.getState().church).toEqual({
        id: 'church-1',
        name: 'Grace Community Church',
        logoUrl: '/uploads/new.png',
        primaryColor: '#ff0000',
        secondaryColor: '#00ff00',
      })
    );
    expect(useThemeStore.getState().primary).toBe('#ff0000');
    expect(useThemeStore.getState().secondary).toBe('#00ff00');
    expect(useThemeStore.getState().logoUrl).toBe('/uploads/new.png');
    expect(toast.success).toHaveBeenCalledWith('Church settings saved!');
  });

  it('uploads a logo with POST /upload/logo (multipart) and includes the returned url on save', async () => {
    loginAs('CHURCH_ADMIN');
    routeGet({
      '/churches/settings': () => single({ ...churchSettings, logoUrl: '' }),
      '/auth/profile': () => single({ church: { ...churchSettings, logoUrl: '/uploads/uploaded.png' } }),
    });
    apiMock.post.mockReturnValue(single({ url: '/uploads/uploaded.png' }));
    apiMock.put.mockReturnValue(single({}));
    render(<SettingsPage />);

    await userEvent.click(await screen.findByRole('button', { name: 'Church Settings' }));
    const file = new File(['png-bytes'], 'logo.png', { type: 'image/png' });
    await userEvent.upload(document.querySelector('input[type="file"]') as HTMLInputElement, file);

    expect(apiMock.post).toHaveBeenCalledTimes(1);
    const [url, body, config] = apiMock.post.mock.calls[0] as [string, FormData, { headers: Record<string, string> }];
    expect(url).toBe('/upload/logo');
    expect(body).toBeInstanceOf(FormData);
    expect(body.get('logo')).toBe(file);
    expect(config.headers['Content-Type']).toBe('multipart/form-data');
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Logo uploaded!'));
    expect(screen.getByRole('img', { name: 'Church logo' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Save Church Settings' }));
    expect(apiMock.put).toHaveBeenCalledWith(
      '/churches/settings',
      expect.objectContaining({ logoUrl: '/uploads/uploaded.png' })
    );
  });

  it('rejects non-image and >5MB logo files without uploading', async () => {
    loginAs('CHURCH_ADMIN');
    routeGet({ '/churches/settings': () => single(churchSettings) });
    render(<SettingsPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Church Settings' }));
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;

    fireEvent.change(input, { target: { files: [new File(['x'], 'a.pdf', { type: 'application/pdf' })] } });
    expect(toast.error).toHaveBeenCalledWith('Please select an image file');

    const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [big] } });
    expect(toast.error).toHaveBeenCalledWith('Image must be less than 5MB');

    expect(apiMock.post).not.toHaveBeenCalled();
  });

  it('toasts when church settings fail to load', async () => {
    loginAs('CHURCH_ADMIN');
    apiMock.get.mockImplementation(() => apiError(500, 'x'));
    render(<SettingsPage />);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Failed to load church settings'));
  });

});

describe('[#19] logo preview URL follows NEXT_PUBLIC_API_BASE', () => {
  afterEach(() => vi.unstubAllEnvs());

  /** Re-imports the page (and its api mock + stores) so module-level env reads see the stub. */
  async function renderFreshSettings(logoUrl: string) {
    vi.resetModules();
    const { default: FreshSettings } = await import('@/app/settings/page');
    const { useAuthStore: freshAuth } = await import('@/lib/stores/auth.store');
    const { apiMock: freshApi } = await import('../../mocks/api');
    const { church, makeUser } = await import('../../utils/auth');

    freshAuth.getState().setAuth(makeUser({ role: 'CHURCH_ADMIN' }), 'tok', church);
    // Depending on Vitest's mock registry the page may get either the original or
    // the re-imported api mock, so stub both.
    for (const mock of new Set([apiMock, freshApi])) {
      mock.get.mockImplementation((url: string) =>
        url.startsWith('/churches/settings')
          ? single({ ...churchSettings, logoUrl })
          : Promise.reject(new Error(`Unexpected GET ${url}`))
      );
    }
    render(<FreshSettings />);
    await userEvent.click(await screen.findByRole('button', { name: 'Church Settings' }));
    return screen.getByRole('img', { name: 'Church logo' });
  }

  it('[#19] uses the API origin from NEXT_PUBLIC_API_BASE, not localhost', async () => {
    vi.stubEnv('NEXT_PUBLIC_API_BASE', 'https://api.example.com/api/v1');
    const img = await renderFreshSettings('/uploads/logos/x.png');
    expect(img).toHaveAttribute('src', 'https://api.example.com/uploads/logos/x.png');
  });

  it('[#19] falls back to the local API origin when NEXT_PUBLIC_API_BASE is unset', async () => {
    const img = await renderFreshSettings('/uploads/logos/x.png');
    expect(img).toHaveAttribute('src', 'http://localhost:5000/uploads/logos/x.png');
  });
});
