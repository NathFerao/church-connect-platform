import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PrayersPage from '@/app/prayers/page';
import { apiMock, paginated, routeGet, single } from '../../mocks/api';
import toast from '../../mocks/toast';
import { loginAs, type Role } from '../../utils/auth';

vi.mock('@/lib/api', () => import('../../mocks/api'));

const items = [
  {
    id: 'p1',
    title: 'Healing for Mum',
    description: 'Surgery on Friday',
    category: 'HEALTH',
    status: 'OPEN',
    isAnonymous: false,
    requester: { firstName: 'Sam', lastName: 'Member' },
    createdAt: '2026-11-01T10:00:00.000Z',
    _count: { prayers: 3, comments: 0 },
  },
  {
    id: 'p2',
    title: 'New job',
    description: 'Interview next week',
    category: 'WORK',
    status: 'ANSWERED',
    isAnonymous: true,
    requester: { firstName: 'Hidden', lastName: 'Person' },
    createdAt: '2026-11-02T10:00:00.000Z',
    _count: { prayers: 0, comments: 0 },
  },
];

describe('prayers page', () => {
  it('lists prayer requests from GET /prayers (paginated shape)', async () => {
    loginAs('MEMBER');
    routeGet({ '/prayers': () => paginated(items) });
    render(<PrayersPage />);

    expect(await screen.findByText('Healing for Mum')).toBeInTheDocument();
    expect(screen.getByText('Health')).toBeInTheDocument();
    expect(screen.getByText(/Sam Member/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '3' })).toBeInTheDocument();
    expect(apiMock.get).toHaveBeenCalledWith('/prayers?page=1&limit=20&sortBy=createdAt&sortOrder=desc');
  });

  it('hides the requester for anonymous requests and marks answered ones', async () => {
    loginAs('MEMBER');
    routeGet({ '/prayers': () => paginated(items) });
    render(<PrayersPage />);

    await screen.findByText('New job');
    expect(screen.queryByText(/Hidden Person/)).not.toBeInTheDocument();
    expect(screen.getByText(/Anonymous ·/)).toBeInTheDocument();
    expect(screen.getByText('✓ Answered')).toBeInTheDocument();
  });

  it('shows the empty state', async () => {
    loginAs('MEMBER');
    routeGet({ '/prayers': () => paginated([]) });
    render(<PrayersPage />);
    expect(await screen.findByText('No prayer requests yet.')).toBeInTheDocument();
  });

  it.each<Role>(['MEMBER', 'LEADER', 'CHURCH_ADMIN'])('lets %s create a request', async (role) => {
    loginAs(role);
    routeGet({ '/prayers': () => paginated([]) });
    render(<PrayersPage />);
    expect(await screen.findByRole('button', { name: '+ New Request' })).toBeInTheDocument();
  });

  it('posts the full form payload, including anonymous/private flags', async () => {
    loginAs('MEMBER');
    routeGet({ '/prayers': () => paginated([]) });
    apiMock.post.mockReturnValue(single({ id: 'new' }));
    render(<PrayersPage />);

    await userEvent.click(await screen.findByRole('button', { name: '+ New Request' }));
    await userEvent.type(screen.getByPlaceholderText('Title'), 'Exams');
    await userEvent.type(screen.getByPlaceholderText('Describe your prayer request…'), 'Finals in June');
    await userEvent.selectOptions(screen.getByRole('combobox'), 'FAMILY');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Anonymous' }));
    await userEvent.click(screen.getByRole('checkbox', { name: /Private/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Submit Request' }));

    expect(apiMock.post).toHaveBeenCalledWith('/prayers', {
      title: 'Exams',
      description: 'Finals in June',
      category: 'FAMILY',
      isAnonymous: true,
      isPrivate: true,
    });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Prayer request submitted'));
  });

  it('defaults to category OTHER, not anonymous, not private', async () => {
    loginAs('MEMBER');
    routeGet({ '/prayers': () => paginated([]) });
    apiMock.post.mockReturnValue(single({}));
    render(<PrayersPage />);

    await userEvent.click(await screen.findByRole('button', { name: '+ New Request' }));
    await userEvent.type(screen.getByPlaceholderText('Title'), 'T');
    await userEvent.type(screen.getByPlaceholderText('Describe your prayer request…'), 'D');
    await userEvent.click(screen.getByRole('button', { name: 'Submit Request' }));

    expect(apiMock.post).toHaveBeenCalledWith('/prayers', {
      title: 'T',
      description: 'D',
      category: 'OTHER',
      isAnonymous: false,
      isPrivate: false,
    });
  });

  it('pray button POSTs then a second click DELETEs /prayers/:id/pray', async () => {
    loginAs('MEMBER');
    const backend = fakePrayBackend({ count: 3, hasPrayed: false });
    render(<PrayersPage />);

    await userEvent.click(await screen.findByRole('button', { name: '3' }));
    expect(apiMock.post).toHaveBeenCalledWith('/prayers/p1/pray');
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Praying for this request'));

    await userEvent.click(await screen.findByRole('button', { name: '4' }));
    expect(apiMock.delete).toHaveBeenCalledWith('/prayers/p1/pray');
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Prayer removed'));
    expect(backend.state).toEqual({ count: 3, hasPrayed: false });
  });

  it('[#15] renders an item with hasPrayed: true in the prayed state', async () => {
    loginAs('MEMBER');
    fakePrayBackend({ count: 3, hasPrayed: true });
    render(<PrayersPage />);

    const btn = await screen.findByRole('button', { name: '3' });
    expect(isPrayedState(btn)).toBe(true);
  });

  it('[#15] renders an item with hasPrayed: false in the not-prayed state', async () => {
    loginAs('MEMBER');
    fakePrayBackend({ count: 3, hasPrayed: false });
    render(<PrayersPage />);

    const btn = await screen.findByRole('button', { name: '3' });
    expect(isPrayedState(btn)).toBe(false);
  });

  it('[#15] clicking an item with hasPrayed: true sends DELETE (not POST) and the count goes down', async () => {
    loginAs('MEMBER');
    fakePrayBackend({ count: 3, hasPrayed: true });
    render(<PrayersPage />);

    await userEvent.click(await screen.findByRole('button', { name: '3' }));

    expect(apiMock.delete).toHaveBeenCalledWith('/prayers/p1/pray');
    expect(apiMock.post).not.toHaveBeenCalled();
    const btn = await screen.findByRole('button', { name: '2' });
    expect(isPrayedState(btn)).toBe(false);
  });

  it('[#15] clicking an item with hasPrayed: false sends POST and the count goes up', async () => {
    loginAs('MEMBER');
    fakePrayBackend({ count: 3, hasPrayed: false });
    render(<PrayersPage />);

    await userEvent.click(await screen.findByRole('button', { name: '3' }));

    expect(apiMock.post).toHaveBeenCalledWith('/prayers/p1/pray');
    expect(apiMock.delete).not.toHaveBeenCalled();
    const btn = await screen.findByRole('button', { name: '4' });
    expect(isPrayedState(btn)).toBe(true);
  });
});

/**
 * Minimal stateful fake of the prayer endpoints for item p1: GET returns the
 * current count and `hasPrayed`, POST/DELETE /prayers/p1/pray change them.
 */
function fakePrayBackend(initial: { count: number; hasPrayed: boolean }) {
  const backend = { state: { ...initial } };
  routeGet({
    '/prayers': () =>
      paginated([
        { ...items[0], hasPrayed: backend.state.hasPrayed, _count: { prayers: backend.state.count, comments: 0 } },
      ]),
  });
  apiMock.post.mockImplementation(() => {
    backend.state = { count: backend.state.count + 1, hasPrayed: true };
    return single({});
  });
  apiMock.delete.mockImplementation(() => {
    backend.state = { count: backend.state.count - 1, hasPrayed: false };
    return single({});
  });
  return backend;
}

/** Prayed state: aria-pressed="true", or the page's current highlighted styling. */
function isPrayedState(btn: HTMLElement) {
  const pressed = btn.getAttribute('aria-pressed');
  if (pressed !== null) return pressed === 'true';
  return btn.className.includes('bg-indigo-100');
}
