import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PrayersPage from '@/app/prayers/page';
import { apiMock, paginatedPage, queryOf, routeGet, single } from '../../mocks/api';
import { loginAs } from '../../utils/auth';

vi.mock('@/lib/api', () => import('../../mocks/api'));

const many = Array.from({ length: 21 }, (_, i) => ({
  id: `q${i}`,
  title: `Request ${i}`,
  description: 'Please pray',
  category: 'OTHER',
  status: 'OPEN',
  isAnonymous: false,
  requester: { firstName: 'Sam', lastName: 'Member' },
  createdAt: '2026-11-01T10:00:00.000Z',
  hasPrayed: false,
  _count: { prayers: i === 20 ? 7 : 0, comments: 0 },
}));

describe('prayers page — paging', () => {
  it('praying on an item from page 2 updates hasPrayed and the count in place, without refetching', async () => {
    loginAs('MEMBER');
    routeGet({
      '/prayers': (url) => {
        const page = Number(queryOf(url).get('page'));
        return paginatedPage(many.slice((page - 1) * 20, page * 20), { page, total: many.length });
      },
    });
    apiMock.post.mockReturnValue(single({}));
    render(<PrayersPage />);

    await screen.findByText('Request 0');
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(apiMock.get).toHaveBeenCalledWith('/prayers?page=2&limit=20&sortBy=createdAt&sortOrder=desc');
    await userEvent.click(await screen.findByRole('button', { name: '7' }));

    expect(apiMock.post).toHaveBeenCalledWith('/prayers/q20/pray');
    const btn = await screen.findByRole('button', { name: '8' });
    expect(btn.className).toContain('bg-indigo-100');
    expect(screen.getByText('Request 0')).toBeInTheDocument();
    expect(screen.getByText('Showing 21 of 21')).toBeInTheDocument();
    expect(apiMock.get).toHaveBeenCalledTimes(2);
  });
});
