import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AnnouncementsPage from '@/app/announcements/page';
import { apiMock, apiError, paginated, routeGet, single } from '../../mocks/api';
import toast from '../../mocks/toast';
import { loginAs, type Role } from '../../utils/auth';

vi.mock('@/lib/api', () => import('../../mocks/api'));

const items = [
  {
    id: 'a1',
    title: 'Sunday picnic',
    content: 'Bring a dish',
    priority: 'HIGH',
    isPublished: true,
    author: { firstName: 'Pat', lastName: 'Pastor' },
    createdAt: '2026-11-01T10:00:00.000Z',
  },
  {
    id: 'a2',
    title: 'Choir practice',
    content: 'Thursday 7pm',
    priority: 'LOW',
    isPublished: true,
    author: { firstName: 'Lee', lastName: 'Leader' },
    createdAt: '2026-10-01T10:00:00.000Z',
  },
];

describe('announcements page', () => {
  it('lists announcements from GET /announcements (paginated shape)', async () => {
    loginAs('MEMBER');
    routeGet({ '/announcements': () => paginated(items) });
    render(<AnnouncementsPage />);

    expect(await screen.findByText('Sunday picnic')).toBeInTheDocument();
    expect(screen.getByText('Choir practice')).toBeInTheDocument();
    expect(screen.getByText('Bring a dish')).toBeInTheDocument();
    expect(screen.getByText('HIGH')).toBeInTheDocument();
    expect(screen.getByText(/By Pat Pastor/)).toBeInTheDocument();
    expect(apiMock.get).toHaveBeenCalledWith('/announcements?page=1&limit=20&sortBy=createdAt&sortOrder=desc');
  });

  it('shows the empty state', async () => {
    loginAs('MEMBER');
    routeGet({ '/announcements': () => paginated([]) });
    render(<AnnouncementsPage />);
    expect(await screen.findByText('No announcements yet.')).toBeInTheDocument();
  });

  it('toasts when the list fails to load', async () => {
    loginAs('MEMBER');
    apiMock.get.mockImplementation(() => apiError(500, 'boom'));
    render(<AnnouncementsPage />);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Failed to load announcements'));
  });

  it('hides "+ New" for MEMBER', async () => {
    loginAs('MEMBER');
    routeGet({ '/announcements': () => paginated(items) });
    render(<AnnouncementsPage />);
    await screen.findByText('Sunday picnic');
    expect(screen.queryByRole('button', { name: '+ New' })).not.toBeInTheDocument();
  });

  it.each<Role>(['CHURCH_ADMIN', 'PASTOR', 'LEADER'])('shows "+ New" for %s', async (role) => {
    loginAs(role);
    routeGet({ '/announcements': () => paginated(items) });
    render(<AnnouncementsPage />);
    expect(await screen.findByRole('button', { name: '+ New' })).toBeInTheDocument();
  });

  // [#8] revised: super admins post app-wide announcements (they still cannot create events)
  it('[#8] SUPER_ADMIN sees "+ New", is told the post goes to every church, and posts it', async () => {
    loginAs('SUPER_ADMIN');
    routeGet({ '/announcements': () => paginated(items) });
    apiMock.post.mockReturnValue(single({ id: 'new', churchId: null }));
    render(<AnnouncementsPage />);

    await userEvent.click(await screen.findByRole('button', { name: '+ New' }));
    expect(screen.getByText(/every church/)).toBeInTheDocument();
    await userEvent.type(screen.getByPlaceholderText('Title'), 'Maintenance tonight');
    await userEvent.type(screen.getByPlaceholderText('Write your announcement…'), 'Back by 10pm');
    await userEvent.click(screen.getByRole('button', { name: 'Post to All Churches' }));

    await waitFor(() =>
      expect(apiMock.post).toHaveBeenCalledWith('/announcements', expect.objectContaining({ title: 'Maintenance tonight' }))
    );
  });

  it('labels app-wide announcements "All churches"', async () => {
    loginAs('MEMBER');
    routeGet({
      '/announcements': () => paginated([
        { ...items[0], id: 'g1', title: 'Platform update', churchId: null },
        { ...items[0], id: 'c1', title: 'Church picnic', churchId: 'church-1' },
      ]),
    });
    render(<AnnouncementsPage />);
    await screen.findByText('Platform update');
    expect(screen.getAllByText('All churches')).toHaveLength(1);
  });

  it('posts title/content/priority with isPublished: true, then reloads the list', async () => {
    loginAs('PASTOR');
    routeGet({ '/announcements': () => paginated(items) });
    apiMock.post.mockReturnValue(single({ id: 'new' }));
    render(<AnnouncementsPage />);

    await userEvent.click(await screen.findByRole('button', { name: '+ New' }));
    await userEvent.type(screen.getByPlaceholderText('Title'), 'Baptism class');
    await userEvent.type(screen.getByPlaceholderText('Write your announcement…'), 'Sign up at the desk');
    await userEvent.selectOptions(screen.getByRole('combobox'), 'URGENT');
    await userEvent.click(screen.getByRole('button', { name: 'Post Announcement' }));

    expect(apiMock.post).toHaveBeenCalledWith('/announcements', {
      title: 'Baptism class',
      content: 'Sign up at the desk',
      priority: 'URGENT',
      isPublished: true,
    });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Announcement created'));
    await waitFor(() => expect(apiMock.get).toHaveBeenCalledTimes(2));
    expect(screen.queryByPlaceholderText('Title')).not.toBeInTheDocument();
  });

  it('defaults priority to MEDIUM and shows the backend error on failure', async () => {
    loginAs('LEADER');
    routeGet({ '/announcements': () => paginated([]) });
    apiMock.post.mockImplementation(() => apiError(403, 'Forbidden'));
    render(<AnnouncementsPage />);

    await userEvent.click(await screen.findByRole('button', { name: '+ New' }));
    await userEvent.type(screen.getByPlaceholderText('Title'), 'T');
    await userEvent.type(screen.getByPlaceholderText('Write your announcement…'), 'C');
    await userEvent.click(screen.getByRole('button', { name: 'Post Announcement' }));

    expect(apiMock.post).toHaveBeenCalledWith('/announcements', expect.objectContaining({ priority: 'MEDIUM' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Forbidden'));
    expect(screen.getByPlaceholderText('Title')).toBeInTheDocument();
  });
});
