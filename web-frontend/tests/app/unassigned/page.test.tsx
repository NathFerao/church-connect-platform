import { describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import UnassignedPage from '@/app/unassigned/page';
import HomePage from '@/app/page';
import { useAuthStore } from '@/lib/stores/auth.store';
import { router } from '../../mocks/next-navigation';
import { church, loginAs, makeUser } from '../../utils/auth';

describe('unassigned page', () => {
  it('renders nothing without a user', () => {
    const { container } = render(<UnassignedPage />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the user their email to pass to an admin', () => {
    useAuthStore.getState().setAuth(makeUser({ churchId: '' }), 'tok', { ...church, id: '' });
    render(<UnassignedPage />);
    expect(screen.getByText('Welcome, Jane!')).toBeInTheDocument();
    expect(screen.getByText('jane@example.com')).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('redirects to /dashboard once the user has a church', async () => {
    loginAs('MEMBER');
    render(<UnassignedPage />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/dashboard'));
  });

  it('logs out and returns to /login', async () => {
    useAuthStore.getState().setAuth(makeUser({ churchId: '' }), 'tok', { ...church, id: '' });
    render(<UnassignedPage />);
    await userEvent.click(screen.getByRole('button', { name: /Logout/ }));
    expect(useAuthStore.getState().token).toBeNull();
    expect(router.push).toHaveBeenCalledWith('/login');
  });
});

describe('home page (/)', () => {
  it('redirects to /login when logged out', async () => {
    render(<HomePage />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/login'));
  });

  it('redirects to /dashboard when logged in', async () => {
    loginAs('MEMBER');
    render(<HomePage />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/dashboard'));
  });
});
