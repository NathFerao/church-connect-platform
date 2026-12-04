import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import AuthCallbackPage from '@/app/auth/callback/page';
import { useAuthStore } from '@/lib/stores/auth.store';
import { apiMock, apiError, single } from '../../../mocks/api';
import toast from '../../../mocks/toast';
import { router } from '../../../mocks/next-navigation';

vi.mock('@/lib/api', () => import('../../../mocks/api'));

// The page reads window.location.search directly (not useSearchParams).
const visit = (query: string) => window.history.replaceState({}, '', `/auth/callback${query}`);

const profile = {
  id: 'g1',
  email: 'g@example.com',
  firstName: 'Gina',
  lastName: 'Google',
  role: 'MEMBER',
  churchId: 'c9',
  avatarUrl: 'https://lh3.googleusercontent.com/a.png',
  church: { id: 'c9', name: 'Hope', logoUrl: null, primaryColor: '#abcdef', secondaryColor: '' },
};

describe('auth/callback page', () => {
  it('fetches /auth/profile with the token as Bearer, stores the session and goes to /dashboard', async () => {
    visit('?token=google-jwt');
    apiMock.get.mockReturnValue(single(profile));
    render(<AuthCallbackPage />);

    expect(screen.getByText('Signing you in…')).toBeInTheDocument();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/dashboard'));

    expect(apiMock.get).toHaveBeenCalledWith('/auth/profile', {
      headers: { Authorization: 'Bearer google-jwt' },
    });
    const s = useAuthStore.getState();
    expect(s.token).toBe('google-jwt');
    expect(s.user).toEqual({
      id: 'g1',
      email: 'g@example.com',
      firstName: 'Gina',
      lastName: 'Google',
      role: 'MEMBER',
      churchId: 'c9',
      avatarUrl: 'https://lh3.googleusercontent.com/a.png',
      birthDate: null,
    });
    // missing colours fall back to defaults
    expect(s.church).toEqual({
      id: 'c9',
      name: 'Hope',
      logoUrl: null,
      primaryColor: '#abcdef',
      secondaryColor: '#10B981',
    });
    expect(toast.success).toHaveBeenCalledWith('Welcome, Gina!');
  });

  it('sends users without a church to /unassigned', async () => {
    visit('?token=t');
    apiMock.get.mockReturnValue(single({ ...profile, churchId: null, church: null }));
    render(<AuthCallbackPage />);

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/unassigned'));
    expect(useAuthStore.getState().token).toBe('t');
    expect(useAuthStore.getState().church).toMatchObject({ id: '', name: 'My Church' });
  });

  it('shows the Google-specific error for ?error=google_failed without calling the API', async () => {
    visit('?error=google_failed');
    render(<AuthCallbackPage />);

    expect(await screen.findByText('Sign-in Failed')).toBeInTheDocument();
    expect(
      screen.getByText('Google sign-in was cancelled or failed. Please try again.')
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to Login' })).toHaveAttribute('href', '/login');
    expect(apiMock.get).not.toHaveBeenCalled();
    expect(useAuthStore.getState().token).toBeNull();
  });

  it('shows a generic error for other error codes', async () => {
    visit('?error=something_else');
    render(<AuthCallbackPage />);
    expect(await screen.findByText('Something went wrong during sign-in.')).toBeInTheDocument();
  });

  it('shows a generic error when there is no token', async () => {
    visit('');
    render(<AuthCallbackPage />);
    expect(await screen.findByText('Something went wrong during sign-in.')).toBeInTheDocument();
    expect(apiMock.get).not.toHaveBeenCalled();
  });

  it('shows an error when the profile request fails and stays logged out', async () => {
    visit('?token=bad');
    apiMock.get.mockImplementation(() => apiError(401, 'Invalid token'));
    render(<AuthCallbackPage />);

    expect(
      await screen.findByText('Failed to fetch your profile. Please try signing in again.')
    ).toBeInTheDocument();
    expect(useAuthStore.getState().token).toBeNull();
    expect(router.replace).not.toHaveBeenCalled();
  });
});
