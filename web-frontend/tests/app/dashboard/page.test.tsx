import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import Dashboard from '@/app/dashboard/page';
import { apiMock, apiError, paginated, routeGet } from '../../mocks/api';
import { loginAs } from '../../utils/auth';

vi.mock('@/lib/api', () => import('../../mocks/api'));

const statValue = (label: string) =>
  screen.getByText(label, { selector: 'p' }).nextElementSibling?.textContent;

describe('dashboard page', () => {
  it('shows totals from each list endpoint pagination and the latest announcement', async () => {
    loginAs('MEMBER');
    routeGet({
      '/announcements': () => paginated([{ id: 'a1', title: 'Latest news', content: 'Body text' }], 12),
      '/prayers': () => paginated([], 7),
      '/testimonies': () => paginated([], 3),
      '/users/church-members': () => paginated([], 42),
    });
    render(<Dashboard />);

    expect(await screen.findByText('Latest news')).toBeInTheDocument();
    expect(screen.getByText('Good day, Jane')).toBeInTheDocument();
    expect(statValue('Announcements')).toBe('12');
    expect(statValue('Prayer Requests')).toBe('7');
    expect(statValue('Testimonies')).toBe('3');
    expect(statValue('Members')).toBe('42');
    expect(screen.getByRole('link', { name: /View all announcements/ })).toHaveAttribute('href', '/announcements');
  });

  it('degrades to zeros when a request fails', async () => {
    loginAs('MEMBER');
    apiMock.get.mockImplementation(() => apiError(500, 'down'));
    render(<Dashboard />);
    expect(await screen.findByText('No announcements yet.')).toBeInTheDocument();
    expect(statValue('Members')).toBe('0');
  });
});
