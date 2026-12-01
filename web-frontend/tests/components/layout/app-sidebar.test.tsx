import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AppSidebar from '@/components/layout/app-sidebar';
import { SidebarProvider } from '@/components/ui/sidebar';
import { useAuthStore } from '@/lib/stores/auth.store';
import { useThemeStore } from '@/lib/stores/theme.store';
import { router, setPathname } from '../../mocks/next-navigation';
import { loginAs, type Role } from '../../utils/auth';

const renderSidebar = () =>
  render(
    <SidebarProvider>
      <AppSidebar />
    </SidebarProvider>
  );

const link = (name: string) => screen.queryByRole('link', { name });

describe('app-sidebar (the sidebar AppShell renders)', () => {
  it('shows the main navigation links for every user', () => {
    loginAs('MEMBER');
    renderSidebar();
    const expected: Record<string, string> = {
      Dashboard: '/dashboard',
      Announcements: '/announcements',
      'Prayer Requests': '/prayers',
      Testimonies: '/testimonies',
      Events: '/events',
      Members: '/members',
      Settings: '/settings',
    };
    for (const [name, href] of Object.entries(expected)) {
      expect(link(name)).toHaveAttribute('href', href);
    }
  });

  it.each<Role>(['MEMBER', 'CHURCH_ADMIN', 'SUPER_ADMIN'])(
    '[#20] has no Messages link and no link to /messages (%s)',
    (role) => {
      loginAs(role);
      renderSidebar();
      expect(link('Messages')).not.toBeInTheDocument();
      expect(screen.queryByText('Messages')).not.toBeInTheDocument();
      const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href') ?? '');
      expect(hrefs.filter((h) => h.startsWith('/messages'))).toEqual([]);
    }
  );

  it.each<Role>(['MEMBER', 'LEADER', 'PASTOR'])('hides admin sections for %s', (role) => {
    loginAs(role);
    renderSidebar();
    expect(screen.queryByText('Church Admin')).not.toBeInTheDocument();
    expect(link('Manage Members')).not.toBeInTheDocument();
    expect(screen.queryByText('Super Admin')).not.toBeInTheDocument();
    expect(link('All Churches')).not.toBeInTheDocument();
  });

  it('shows Church Admin section (but not Super Admin) for CHURCH_ADMIN', () => {
    loginAs('CHURCH_ADMIN');
    renderSidebar();
    expect(screen.getByText('Church Admin')).toBeInTheDocument();
    expect(link('Manage Members')).toHaveAttribute('href', '/admin/members');
    expect(screen.queryByText('Super Admin')).not.toBeInTheDocument();
    expect(link('All Churches')).not.toBeInTheDocument();
  });

  it('shows both Church Admin and Super Admin sections for SUPER_ADMIN', () => {
    loginAs('SUPER_ADMIN');
    renderSidebar();
    expect(link('Manage Members')).toHaveAttribute('href', '/admin/members');
    expect(screen.getByText('Super Admin')).toBeInTheDocument();
    expect(link('All Churches')).toHaveAttribute('href', '/admin/churches');
  });

  it('marks the link for the current path as active', () => {
    loginAs('MEMBER');
    setPathname('/events');
    renderSidebar();
    expect(link('Events')).toHaveAttribute('data-active', 'true');
    expect(link('Dashboard')).toHaveAttribute('data-active', 'false');
  });

  it('toggles dark mode from the footer button', async () => {
    loginAs('MEMBER');
    renderSidebar();
    await userEvent.click(screen.getByRole('button', { name: /Dark Mode/ }));
    expect(useThemeStore.getState().isDark).toBe(true);
    expect(document.documentElement).toHaveClass('dark');
    expect(screen.getByRole('button', { name: /Light Mode/ })).toBeInTheDocument();
  });

  it('logs out and navigates to /login', async () => {
    loginAs('MEMBER');
    renderSidebar();
    await userEvent.click(screen.getByRole('button', { name: /Logout/ }));
    expect(useAuthStore.getState().token).toBeNull();
    expect(router.push).toHaveBeenCalledWith('/login');
  });
});
