import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import LoginPage from '@/app/login/page';
import { useAuthStore } from '@/lib/stores/auth.store';
import { apiMock, apiError, single } from '../../mocks/api';
import toast from '../../mocks/toast';
import { router } from '../../mocks/next-navigation';
import { captureLocationAssign } from '../../utils/location';
import { loginAs } from '../../utils/auth';

vi.mock('@/lib/api', () => import('../../mocks/api'));

const apiUser = {
  id: 'u1',
  email: 'pat@example.com',
  firstName: 'Pat',
  lastName: 'Smith',
  role: 'PASTOR',
  churchId: 'c1',
  avatarUrl: null,
  church: {
    id: 'c1',
    name: 'Grace',
    logoUrl: '/uploads/l.png',
    primaryColor: '#000111',
    secondaryColor: '#222333',
  },
};

async function fillAndSubmit(email = 'pat@example.com', password = 'secret123') {
  await userEvent.type(screen.getByPlaceholderText('you@example.com'), email);
  await userEvent.type(screen.getByPlaceholderText('••••••••'), password);
  await userEvent.click(screen.getByRole('button', { name: 'Sign In' }));
}

describe('login page', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('posts email/password to /auth/login, stores the session and goes to /dashboard', async () => {
    apiMock.post.mockReturnValue(single({ user: apiUser, token: 'jwt-abc' }));
    render(<LoginPage />);

    await fillAndSubmit();

    expect(apiMock.post).toHaveBeenCalledWith('/auth/login', {
      email: 'pat@example.com',
      password: 'secret123',
    });
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/dashboard'));

    const s = useAuthStore.getState();
    expect(s.token).toBe('jwt-abc');
    expect(s.user).toEqual({
      id: 'u1',
      email: 'pat@example.com',
      firstName: 'Pat',
      lastName: 'Smith',
      role: 'PASTOR',
      churchId: 'c1',
      avatarUrl: null,
      birthDate: null,
    });
    expect(s.church).toEqual(apiUser.church);
    expect(s.isLoading).toBe(false);
    expect(toast.success).toHaveBeenCalledWith('Welcome back!');
    // church was included in the login response, so no profile lookup is needed
    expect(apiMock.get).not.toHaveBeenCalled();
  });

  it('fetches /auth/profile with the new token when the login response has no church', async () => {
    const { church, ...userWithoutChurch } = apiUser;
    apiMock.post.mockReturnValue(single({ user: userWithoutChurch, token: 'jwt-xyz' }));
    apiMock.get.mockReturnValue(single({ ...userWithoutChurch, church }));
    render(<LoginPage />);

    await fillAndSubmit();

    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/dashboard'));
    expect(apiMock.get).toHaveBeenCalledWith('/auth/profile', {
      headers: { Authorization: 'Bearer jwt-xyz' },
    });
    expect(useAuthStore.getState().church).toEqual(church);
  });

  it('sends users without a church to /unassigned', async () => {
    const { church: _c, ...noChurch } = apiUser;
    void _c;
    apiMock.post.mockReturnValue(single({ user: { ...noChurch, churchId: null }, token: 't' }));
    apiMock.get.mockReturnValue(single({ ...noChurch, churchId: null, church: null }));
    render(<LoginPage />);

    await fillAndSubmit();

    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/unassigned'));
    expect(useAuthStore.getState().token).toBe('t');
  });

  it('shows the backend error and stays logged out on failure', async () => {
    apiMock.post.mockImplementation(() => apiError(401, 'Invalid credentials'));
    render(<LoginPage />);

    await fillAndSubmit('pat@example.com', 'wrong');

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Invalid credentials'));
    expect(useAuthStore.getState().token).toBeNull();
    expect(useAuthStore.getState().isLoading).toBe(false);
    expect(router.push).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Sign In' })).toBeEnabled();
  });

  it('falls back to a generic error message', async () => {
    apiMock.post.mockImplementation(() => Promise.reject(new Error('Network Error')));
    render(<LoginPage />);
    await fillAndSubmit();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Login failed'));
  });

  it('"Continue with Google" goes to ${API_BASE}/auth/google without doubling /api/v1', async () => {
    const loc = captureLocationAssign();
    render(<LoginPage />);

    await userEvent.click(screen.getByRole('button', { name: /Continue with Google/ }));

    expect(loc.href).toBe('http://localhost:5000/api/v1/auth/google');
    expect(loc.href.match(/\/api\/v1/g)).toHaveLength(1);
  });

  it('uses NEXT_PUBLIC_API_BASE for the Google URL when set', async () => {
    vi.stubEnv('NEXT_PUBLIC_API_BASE', 'https://api.example.com/api/v1');
    vi.resetModules();
    const { default: FreshLogin } = await import('@/app/login/page');
    const loc = captureLocationAssign();
    render(<FreshLogin />);

    await userEvent.click(screen.getByRole('button', { name: /Continue with Google/ }));

    expect(loc.href).toBe('https://api.example.com/api/v1/auth/google');
    expect(loc.href.match(/\/api\/v1/g)).toHaveLength(1);
    vi.unstubAllEnvs();
  });

  it('redirects to /dashboard when already logged in', async () => {
    loginAs('MEMBER');
    render(<LoginPage />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/dashboard'));
  });

  it('links to register and forgot-password', () => {
    render(<LoginPage />);
    expect(screen.getByRole('link', { name: 'Register' })).toHaveAttribute('href', '/register');
    expect(screen.getByRole('link', { name: 'Forgot password?' })).toHaveAttribute('href', '/forgot-password');
  });
});
