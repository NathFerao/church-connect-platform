import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import EventsPage from '@/app/events/page';
import { apiMock, apiError, paginated, routeGet, single } from '../../mocks/api';
import toast from '../../mocks/toast';
import { loginAs, type Role } from '../../utils/auth';

vi.mock('@/lib/api', () => import('../../mocks/api'));

// Only Date is faked so userEvent's timers keep working. "Today" is
// Wed 10 June 2026; 14 June 2026 is a Sunday.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 5, 10, 12, 0, 0));
});
afterEach(() => {
  vi.useRealTimers();
});

const iso = (local: string) => new Date(local).toISOString();

interface EventFixture {
  id: string;
  title: string;
  description: string;
  type: string;
  location: string | null;
  startTime: string;
  endTime: string;
  isAllDay: boolean;
  isPublic: boolean;
  maxCapacity: number | null;
  recurrenceGroupId: string | null;
  createdAt: string;
  _count: { registrations: number };
  isRegistered: boolean;
}

const events: EventFixture[] = [
  {
    id: 'e1',
    title: 'Sunday Service',
    description: 'Weekly worship',
    type: 'SERVICE',
    location: 'Main Hall',
    startTime: iso('2026-06-14T09:00'),
    endTime: iso('2026-06-14T10:30'),
    isAllDay: false,
    isPublic: true,
    maxCapacity: 100,
    recurrenceGroupId: 'grp-1',
    createdAt: iso('2026-06-01T09:00'),
    _count: { registrations: 10 },
    isRegistered: false,
  },
  {
    id: 'e2',
    title: 'Youth Night',
    description: 'Games and pizza',
    type: 'YOUTH_EVENT',
    location: null,
    startTime: iso('2026-07-03T18:00'),
    endTime: iso('2026-07-03T21:00'),
    isAllDay: false,
    isPublic: false,
    maxCapacity: 2,
    recurrenceGroupId: null,
    createdAt: iso('2026-06-01T09:00'),
    _count: { registrations: 2 },
    isRegistered: false,
  },
];

async function renderAs(role: Role, list = events) {
  loginAs(role);
  routeGet({ '/events': () => paginated(list) });
  render(<EventsPage />);
  await screen.findByRole('heading', { name: 'Events' });
  if (list.length) await screen.findByText(list[0].title);
}

/** Opens the form and fills title/description and a start on 14 June 2026 09:00 (end auto = 10:00). */
async function fillBasics() {
  await userEvent.click(screen.getByRole('button', { name: /New Event/ }));
  await userEvent.type(screen.getByPlaceholderText('Sunday Service'), 'Prayer Night');
  await userEvent.type(screen.getByPlaceholderText('Join us for worship and fellowship…'), 'Pray together');
  await userEvent.type(screen.getByPlaceholderText('Main Sanctuary'), 'Chapel');
  await userEvent.selectOptions(screen.getAllByRole('combobox')[0], 'PRAYER_MEETING');

  await userEvent.click(screen.getAllByRole('button', { name: /Pick date & time/ })[0]);
  await userEvent.click(screen.getByRole('button', { name: '14' }));
  await userEvent.click(screen.getByRole('button', { name: 'Done' }));
}

describe('events page — list', () => {
  it('lists events from GET /events grouped by month', async () => {
    await renderAs('MEMBER');
    expect(apiMock.get).toHaveBeenCalledWith('/events?page=1&limit=20&sortBy=startTime&sortOrder=asc');
    expect(screen.getByText('June 2026')).toBeInTheDocument();
    expect(screen.getByText('July 2026')).toBeInTheDocument();
    expect(screen.getByText('Sunday Service')).toBeInTheDocument();
    expect(screen.getByText('Main Hall')).toBeInTheDocument();
    expect(screen.getByText('Recurring')).toBeInTheDocument();
    expect(screen.getByText('Public')).toBeInTheDocument();
    expect(screen.getByText('2 upcoming events')).toBeInTheDocument();
  });

  it('shows capacity and disables Register when full', async () => {
    await renderAs('MEMBER');
    expect(screen.getByText('10/100')).toBeInTheDocument();
    expect(screen.getByText(/2\/2 · Full/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Full' })).toBeDisabled();
  });

  it('shows the empty state with role-specific hint', async () => {
    await renderAs('MEMBER', []);
    expect(await screen.findByText('No events scheduled')).toBeInTheDocument();
    expect(screen.getByText('Check back soon!')).toBeInTheDocument();
  });

  it('registers and unregisters', async () => {
    const registered = [{ ...events[1], id: 'e3', title: 'Registered one', maxCapacity: null, isRegistered: true }];
    await renderAs('MEMBER', [events[0], ...registered]);
    apiMock.post.mockReturnValue(single({}));
    apiMock.delete.mockReturnValue(single({}));

    await userEvent.click(screen.getByRole('button', { name: 'Register' }));
    expect(apiMock.post).toHaveBeenCalledWith('/events/e1/register');

    // Registration now updates in place, so e1 also shows "Registered": target e3's card.
    const e3Card = screen.getByText('Registered one').closest('.relative') as HTMLElement;
    await userEvent.click(within(e3Card).getByRole('button', { name: 'Registered' }));
    expect(apiMock.delete).toHaveBeenCalledWith('/events/e3/register');
  });
});

describe('events page — role gating', () => {
  it('hides New Event, Edit and Delete for MEMBER', async () => {
    await renderAs('MEMBER');
    expect(screen.queryByRole('button', { name: /New Event/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  });

  it.each<Role>(['CHURCH_ADMIN', 'PASTOR', 'LEADER'])('shows New Event, Edit and Delete for %s', async (role) => {
    await renderAs(role);
    expect(screen.getByRole('button', { name: /New Event/ })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Edit' })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: 'Delete' })).toHaveLength(2);
  });

  it('[#8] hides New Event, Edit and Delete for SUPER_ADMIN (super admins are not part of a church)', async () => {
    await renderAs('SUPER_ADMIN');
    expect(screen.queryByRole('button', { name: /New Event/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  });
});

describe('events page — create', () => {
  it('posts a single event with ISO times and no recurrence', async () => {
    await renderAs('PASTOR');
    apiMock.post.mockReturnValue(single({ seriesCount: 1 }));
    await fillBasics();
    fireEvent.change(screen.getByPlaceholderText('No capacity limit'), { target: { value: '50' } });
    await userEvent.click(screen.getByRole('checkbox', { name: 'Public Event' }));

    await userEvent.click(screen.getByRole('button', { name: 'Create Event' }));

    expect(apiMock.post).toHaveBeenCalledWith('/events', {
      title: 'Prayer Night',
      description: 'Pray together',
      type: 'PRAYER_MEETING',
      location: 'Chapel',
      startTime: iso('2026-06-14T09:00'),
      endTime: iso('2026-06-14T10:00'),
      isAllDay: false,
      isPublic: true,
      maxCapacity: 50,
      recurrence: undefined,
    });
    const payload = apiMock.post.mock.calls[0][1] as Record<string, unknown>;
    expect('recurrence' in payload ? payload.recurrence : undefined).toBeUndefined();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Event created'));
  });

  it('sends location/maxCapacity as null when left blank', async () => {
    await renderAs('LEADER');
    apiMock.post.mockReturnValue(single({ seriesCount: 1 }));
    await fillBasics();
    await userEvent.clear(screen.getByPlaceholderText('Main Sanctuary'));
    await userEvent.click(screen.getByRole('button', { name: 'Create Event' }));

    expect(apiMock.post).toHaveBeenCalledWith('/events', expect.objectContaining({ location: null, maxCapacity: null }));
  });

  it('weekly recurrence sends { type, weekDays, weeksCount, customDates }', async () => {
    await renderAs('CHURCH_ADMIN');
    apiMock.post.mockReturnValue(single({ seriesCount: 4 }));
    await fillBasics();

    await userEvent.click(screen.getByRole('button', { name: 'Weekly' }));
    await userEvent.click(screen.getByRole('button', { name: 'We' }));
    await userEvent.click(screen.getByRole('button', { name: 'Su' }));
    const weeks = screen.getAllByRole('spinbutton').find((el) => (el as HTMLInputElement).max === '52')!;
    fireEvent.change(weeks, { target: { value: '2' } });

    expect(screen.getByText('4 events will be created')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Create 4 Events' }));

    expect(apiMock.post).toHaveBeenCalledWith(
      '/events',
      expect.objectContaining({
        startTime: iso('2026-06-14T09:00'),
        recurrence: { type: 'weekly', weekDays: [0, 3], weeksCount: 2, customDates: [] },
      })
    );
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Created 4 events'));
  });

  it('weekly recurrence with no days selected is blocked', async () => {
    await renderAs('CHURCH_ADMIN');
    await fillBasics();
    await userEvent.click(screen.getByRole('button', { name: 'Weekly' }));
    expect(screen.getByText('Select at least one day above')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Create Event' }));

    expect(toast.error).toHaveBeenCalledWith('Select at least one day');
    expect(apiMock.post).not.toHaveBeenCalled();
  });

  it('custom recurrence sends customDates including the start date', async () => {
    await renderAs('CHURCH_ADMIN');
    apiMock.post.mockReturnValue(single({ seriesCount: 3 }));
    await fillBasics();

    await userEvent.click(screen.getByRole('button', { name: 'Custom dates' }));
    await userEvent.click(screen.getByRole('button', { name: '27' }));
    await userEvent.click(screen.getByRole('button', { name: '20' }));
    await userEvent.click(screen.getByRole('button', { name: /^Create \d+ Events$/ }));

    expect(apiMock.post).toHaveBeenCalledWith(
      '/events',
      expect.objectContaining({
        recurrence: { type: 'custom', weekDays: [], weeksCount: 4, customDates: ['2026-06-14', '2026-06-20', '2026-06-27'] },
      })
    );
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Created 3 events'));
  });

  it('blocks submit without start/end times', async () => {
    await renderAs('PASTOR');
    await userEvent.click(screen.getByRole('button', { name: /New Event/ }));
    await userEvent.type(screen.getByPlaceholderText('Sunday Service'), 'X');
    await userEvent.type(screen.getByPlaceholderText('Join us for worship and fellowship…'), 'Y');
    await userEvent.click(screen.getByRole('button', { name: 'Create Event' }));

    expect(toast.error).toHaveBeenCalledWith('Please select start and end times');
    expect(apiMock.post).not.toHaveBeenCalled();
  });

  it('shows the backend error when create fails', async () => {
    await renderAs('PASTOR');
    apiMock.post.mockImplementation(() => apiError(400, 'Validation failed'));
    await fillBasics();
    await userEvent.click(screen.getByRole('button', { name: 'Create Event' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Validation failed'));
  });
});

describe('events page — edit and delete', () => {
  it('edits with PUT /events/:id and hides the recurrence picker', async () => {
    await renderAs('PASTOR');
    apiMock.put.mockReturnValue(single({}));

    await userEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]);
    expect(screen.getByText('Editing: Sunday Service')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Weekly' })).not.toBeInTheDocument();

    const title = screen.getByPlaceholderText('Sunday Service');
    await userEvent.clear(title);
    await userEvent.type(title, 'Sunday Service (moved)');
    await userEvent.click(screen.getByRole('button', { name: 'Update Event' }));

    expect(apiMock.put).toHaveBeenCalledWith('/events/e1', {
      title: 'Sunday Service (moved)',
      description: 'Weekly worship',
      type: 'SERVICE',
      location: 'Main Hall',
      startTime: iso('2026-06-14T09:00'),
      endTime: iso('2026-06-14T10:30'),
      isAllDay: false,
      isPublic: true,
      maxCapacity: 100,
      recurrence: undefined,
    });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Event updated'));
  });

  it('deletes a whole recurring series via DELETE /events/series/:groupId', async () => {
    await renderAs('CHURCH_ADMIN');
    apiMock.delete.mockReturnValue(single({}));
    await userEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0]);

    expect(screen.getByText('This is part of a recurring series.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Entire series' }));
    expect(apiMock.delete).toHaveBeenCalledWith('/events/series/grp-1');
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Series deleted'));
  });

  it('deletes one occurrence of a series via DELETE /events/:id', async () => {
    await renderAs('CHURCH_ADMIN');
    apiMock.delete.mockReturnValue(single({}));
    await userEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0]);
    await userEvent.click(screen.getByRole('button', { name: 'This event only' }));
    expect(apiMock.delete).toHaveBeenCalledWith('/events/e1');
  });

  it('deletes a non-recurring event via DELETE /events/:id', async () => {
    await renderAs('CHURCH_ADMIN');
    apiMock.delete.mockReturnValue(single({}));
    const card = screen.getByText('Youth Night').closest('.relative') as HTMLElement;
    await userEvent.click(within(card).getByRole('button', { name: 'Delete' }));
    expect(within(card).queryByRole('button', { name: 'Entire series' })).not.toBeInTheDocument();
    // the overlay's confirm button is also called "Delete"
    const buttons = within(card).getAllByRole('button', { name: 'Delete' });
    await userEvent.click(buttons[buttons.length - 1]);
    expect(apiMock.delete).toHaveBeenCalledWith('/events/e2');
  });
});
