import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AnnouncementsPage from '@/app/announcements/page';
import { apiMock, paginatedPage, queryOf, routeGet, single } from '../../mocks/api';
import { loginAs } from '../../utils/auth';

vi.mock('@/lib/api', () => import('../../mocks/api'));

const many = Array.from({ length: 25 }, (_, i) => ({
  id: `n${i}`,
  title: `Notice ${i}`,
  content: 'Body',
  priority: 'LOW',
  isPublished: true,
  author: { firstName: 'Pat', lastName: 'Pastor' },
  createdAt: '2026-11-01T10:00:00.000Z',
}));

function servePages() {
  routeGet({
    '/announcements': (url) => {
      const page = Number(queryOf(url).get('page'));
      return paginatedPage(many.slice((page - 1) * 20, page * 20), { page, total: many.length });
    },
  });
}

describe('announcements page — paging', () => {
  it('loads 20, then "Load more" requests page=2 and appends', async () => {
    loginAs('MEMBER');
    servePages();
    render(<AnnouncementsPage />);

    await screen.findByText('Notice 0');
    expect(apiMock.get).toHaveBeenCalledWith('/announcements?page=1&limit=20&sortBy=createdAt&sortOrder=desc');
    expect(screen.getByText('Showing 20 of 25')).toBeInTheDocument();
    expect(screen.queryByText('Notice 20')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));

    expect(apiMock.get).toHaveBeenCalledWith('/announcements?page=2&limit=20&sortBy=createdAt&sortOrder=desc');
    expect(await screen.findByText('Notice 24')).toBeInTheDocument();
    expect(screen.getByText('Notice 0')).toBeInTheDocument();
    expect(screen.getByText('Showing 25 of 25')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('creating an announcement reloads from page 1', async () => {
    loginAs('PASTOR');
    servePages();
    apiMock.post.mockReturnValue(single({ id: 'new' }));
    render(<AnnouncementsPage />);
    await screen.findByText('Notice 0');
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    await screen.findByText('Notice 24');

    await userEvent.click(screen.getByRole('button', { name: '+ New' }));
    await userEvent.type(screen.getByPlaceholderText('Title'), 'Fresh');
    await userEvent.type(screen.getByPlaceholderText('Write your announcement…'), 'Body');
    await userEvent.click(screen.getByRole('button', { name: 'Post Announcement' }));

    await waitFor(() =>
      expect(apiMock.get).toHaveBeenLastCalledWith('/announcements?page=1&limit=20&sortBy=createdAt&sortOrder=desc')
    );
    await waitFor(() => expect(screen.queryByText('Notice 24')).not.toBeInTheDocument());
    expect(screen.getByText('Showing 20 of 25')).toBeInTheDocument();
  });
});
