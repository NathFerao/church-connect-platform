import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TestimoniesPage from '@/app/testimonies/page';
import { apiMock, paginatedPage, queryOf, routeGet, single } from '../../mocks/api';
import { loginAs } from '../../utils/auth';

vi.mock('@/lib/api', () => import('../../mocks/api'));

// loginAs() gives the logged-in user id "user-1"; story 20 is their draft, on page 2.
const many = Array.from({ length: 21 }, (_, i) => ({
  id: `s${i}`,
  title: `Story ${i}`,
  content: 'Text',
  category: 'OTHER',
  isPublished: i !== 20,
  isFeatured: false,
  authorId: i === 20 ? 'user-1' : 'user-2',
  author: i === 20 ? { id: 'user-1', firstName: 'Jane', lastName: 'Doe' } : { id: 'user-2', firstName: 'Ann', lastName: 'Brown' },
  createdAt: '2026-11-03T10:00:00.000Z',
}));

describe('testimonies page — paging', () => {
  it('publishing a draft loaded from page 2 updates it in place', async () => {
    loginAs('MEMBER');
    routeGet({
      '/testimonies': (url) => {
        const page = Number(queryOf(url).get('page'));
        return paginatedPage(many.slice((page - 1) * 20, page * 20), { page, total: many.length });
      },
    });
    apiMock.put.mockReturnValue(single({}));
    render(<TestimoniesPage />);

    await screen.findByText('Story 0');
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(apiMock.get).toHaveBeenCalledWith('/testimonies?page=2&limit=20&sortBy=createdAt&sortOrder=desc');
    await userEvent.click(await screen.findByRole('button', { name: 'Publish' }));

    expect(apiMock.put).toHaveBeenCalledWith('/testimonies/s20', { isPublished: true });
    await waitFor(() => expect(screen.queryByText('Draft - Not published')).not.toBeInTheDocument());
    expect(screen.getByText('Story 20')).toBeInTheDocument();
    expect(screen.getByText('Story 0')).toBeInTheDocument();
    expect(apiMock.get).toHaveBeenCalledTimes(2);
  });
});
