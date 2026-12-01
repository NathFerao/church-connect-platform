import { describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import AppShell from '@/components/layout/AppShell';
import { useAuthStore } from '@/lib/stores/auth.store';
import { router } from '../../mocks/next-navigation';
import { church, loginAs, makeUser } from '../../utils/auth';

const renderShell = () =>
  render(
    <AppShell>
      <p>protected content</p>
    </AppShell>
  );

describe('AppShell', () => {
  it('redirects to /login when there is no token and hides children', async () => {
    renderShell();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/login'));
    expect(screen.queryByText('protected content')).not.toBeInTheDocument();
    expect(screen.getByText('Loading...')).toBeInTheDocument();
  });

  it('redirects to /unassigned when logged in without a church', async () => {
    useAuthStore.getState().setAuth(makeUser({ churchId: '' }), 'tok', { ...church, id: '' });
    renderShell();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/unassigned'));
    expect(router.replace).not.toHaveBeenCalledWith('/login');
    expect(screen.queryByText('protected content')).not.toBeInTheDocument();
  });

  it('renders children, sidebar and user name when logged in with a church', async () => {
    loginAs('MEMBER');
    renderShell();
    expect(await screen.findByText('protected content')).toBeInTheDocument();
    expect(screen.getByText('Jane Doe')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Announcements/ })).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('redirects to /login when the user logs out while inside the shell', async () => {
    loginAs('MEMBER');
    renderShell();
    await screen.findByText('protected content');

    useAuthStore.getState().logout();

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/login'));
    await waitFor(() => expect(screen.queryByText('protected content')).not.toBeInTheDocument());
  });
});
