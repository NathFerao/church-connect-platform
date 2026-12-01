import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import EventsPage from '@/app/events/page';
import { apiMock, paginated, paginatedPage, queryOf, routeGet, single } from '../../mocks/api';
import { loginAs } from '../../utils/auth';

vi.mock('@/lib/api', () => import('../../mocks/api'));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 5, 1, 12, 0, 0));
});
afterEach(() => {
  vi.useRealTimers();
});

const iso = (local: string) => new Date(local).toISOString();
const pad = (n: number) => String(n).padStart(2, '0');

function makeEvent(i: number, day: string) {
  return {
    id: `ev${i}`,
    title: `Gathering ${i}`,
    description: 'Come along',
    type: 'SOCIAL',
    location: null,
    startTime: iso(`${day}T09:00`),
    endTime: iso(`${day}T10:00`),
    isAllDay: false,
    isPublic: false,
    maxCapacity: null as number | null,
    recurrenceGroupId: null,
    createdAt: iso('2026-05-01T09:00'),
    _count: { registrations: 0 },
    isRegistered: false,
  };
}

// 21 June events (page 1 holds 20, page 2 starts with the 21st), then one in July.
const many = [
  ...Array.from({ length: 21 }, (_, i) => makeEvent(i, `2026-06-${pad(2 + i)}`)),
  makeEvent(21, '2026-07-02'),
];

function servePages() {
  routeGet({
    '/events': (url) => {
      const page = Number(queryOf(url).get('page'));
      return paginatedPage(many.slice((page - 1) * 20, page * 20), { page, total: many.length });
    },
  });
}

describe('events page — paging', () => {
  it('"Load more" requests page=2 and keeps month grouping across pages', async () => {
    loginAs('MEMBER');
    servePages();
    render(<EventsPage />);
    await screen.findByText('Gathering 0');
    expect(apiMock.get).toHaveBeenCalledWith('/events?page=1&limit=20&sortBy=startTime&sortOrder=asc');
    expect(screen.getByText('22 upcoming events')).toBeInTheDocument();
    expect(screen.getByText('Showing 20 of 22')).toBeInTheDocument();
    expect(screen.queryByText('July 2026')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(apiMock.get).toHaveBeenCalledWith('/events?page=2&limit=20&sortBy=startTime&sortOrder=asc');
    expect(await screen.findByText('Gathering 21')).toBeInTheDocument();

    // The June event from page 2 joins the existing June heading; no second June heading.
    expect(screen.getAllByText('June 2026')).toHaveLength(1);
    expect(screen.getAllByText('July 2026')).toHaveLength(1);
    const june = screen.getByText('June 2026').parentElement as HTMLElement;
    expect(within(june).getByText('Gathering 20')).toBeInTheDocument();
    expect(within(june).getByText('Gathering 0')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('registering for an event on page 2 updates it in place without reloading', async () => {
    loginAs('MEMBER');
    servePages();
    apiMock.post.mockReturnValue(single({}));
    apiMock.delete.mockReturnValue(single({}));
    render(<EventsPage />);
    await screen.findByText('Gathering 0');
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    const card = (await screen.findByText('Gathering 21')).closest('.relative') as HTMLElement;

    await userEvent.click(within(card).getByRole('button', { name: 'Register' }));
    expect(apiMock.post).toHaveBeenCalledWith('/events/ev21/register');
    expect(await within(card).findByRole('button', { name: 'Registered' })).toBeInTheDocument();

    await userEvent.click(within(card).getByRole('button', { name: 'Registered' }));
    expect(apiMock.delete).toHaveBeenCalledWith('/events/ev21/register');
    expect(await within(card).findByRole('button', { name: 'Register' })).toBeInTheDocument();

    expect(screen.getByText('Gathering 0')).toBeInTheDocument();
    expect(apiMock.get).toHaveBeenCalledTimes(2);
  });

  it('registration adjusts the capacity count in place', async () => {
    loginAs('MEMBER');
    routeGet({ '/events': () => paginated([{ ...makeEvent(0, '2026-06-14'), maxCapacity: 5, _count: { registrations: 3 } }]) });
    apiMock.post.mockReturnValue(single({}));
    render(<EventsPage />);
    expect(await screen.findByText('3/5')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Register' }));
    expect(await screen.findByText('4/5')).toBeInTheDocument();
  });
});
