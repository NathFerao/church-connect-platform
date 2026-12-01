import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import EventsScreen from '../../src/screens/EventsScreen';
import apiModule from '../../src/services/api';
import type { MockApi } from '../helpers/apiMock';
import { getInputByLabel, renderWithProviders, resetStores, setLoggedIn } from '../helpers/render';
import { apiError, CREATOR_ROLES, makeUser, ok, paginated } from '../helpers/fixtures';

jest.mock('../../src/services/api', () => require('../helpers/apiMock'));
const api = apiModule as unknown as MockApi;

const ME = 'user-1';

// Fixtures carry both shapes: the legacy `registrations` array the screen reads today and
// the fields the backend actually returns (isRegistered, _count.registrations), kept
// consistent, so these tests hold before and after the [#14] fix.
function makeEvent(overrides: Record<string, unknown> = {}) {
  return {
    id: 'e1', title: 'Sunday Service', description: 'Weekly worship', type: 'SERVICE',
    location: 'Main Hall', startTime: '2026-05-03T09:00:00', endTime: '2026-05-03T11:00:00',
    isAllDay: false, isPublic: true, maxCapacity: null, recurrenceGroupId: null,
    registrations: [], isRegistered: false, _count: { registrations: 0 },
    ...overrides,
  };
}

const events = [
  makeEvent(),
  makeEvent({
    id: 'e2', title: 'Youth Camp', type: 'YOUTH_EVENT', location: null,
    startTime: '2026-06-10T00:00:00', endTime: '2026-06-12T00:00:00', isAllDay: true,
    maxCapacity: 10, registrations: [{ id: 'r1', userId: ME }, { id: 'r2', userId: 'other' }],
    isRegistered: true, _count: { registrations: 2 },
  }),
  makeEvent({
    id: 'e3', title: 'Leaders Retreat', type: 'CONFERENCE',
    startTime: '2026-06-20T09:00:00', endTime: '2026-06-20T17:00:00',
    maxCapacity: 1, registrations: [{ id: 'r3', userId: 'other' }], recurrenceGroupId: 'series-1',
    isRegistered: false, _count: { registrations: 1 },
  }),
];

let alertSpy: jest.SpyInstance;

beforeEach(() => {
  resetStores();
  api.get.mockResolvedValue(paginated(events));
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

async function renderAs(role = 'MEMBER') {
  setLoggedIn(makeUser({ id: ME, role }));
  renderWithProviders(<EventsScreen />);
  await screen.findByText('Sunday Service');
}

/** The card (Card testID) that contains the given title. */
function card(title: string) {
  return screen.getAllByTestId('card').find((c) => within(c).queryByText(title))!;
}

describe('EventsScreen: list', () => {
  it('requests events sorted by start time and groups them under month headers', async () => {
    await renderAs();
    expect(api.get).toHaveBeenCalledWith('/events?limit=200&page=1&sortBy=startTime&sortOrder=asc');
    expect(screen.getByText('May 2026')).toBeTruthy();
    expect(screen.getByText('June 2026')).toBeTruthy();
    expect(screen.getByText('Youth Camp')).toBeTruthy();
    expect(screen.getByText('Leaders Retreat')).toBeTruthy();
  });

  it('shows type, time, location, capacity and recurrence details', async () => {
    await renderAs();
    const service = within(card('Sunday Service'));
    expect(service.getByText('Service')).toBeTruthy();
    expect(service.getByText('9:00 AM – 11:00 AM')).toBeTruthy();
    expect(service.getByText(/Main Hall/)).toBeTruthy();

    const camp = within(card('Youth Camp'));
    expect(camp.getByText('All day')).toBeTruthy();
    expect(camp.getByText('2/10 spots')).toBeTruthy();

    const retreat = within(card('Leaders Retreat'));
    expect(retreat.getByText('Recurring')).toBeTruthy();
    expect(retreat.getByText('1/1 spots · FULL')).toBeTruthy();
  });

  it('labels the button Register, Leave or Full from the registrations array', async () => {
    await renderAs();
    expect(within(card('Sunday Service')).getByText('Register')).toBeTruthy();
    expect(within(card('Youth Camp')).getByText('Leave')).toBeTruthy();
    expect(within(card('Leaders Retreat')).getByText('Full')).toBeTruthy();
  });

  it('shows the empty state', async () => {
    api.get.mockResolvedValue(paginated([]));
    setLoggedIn(makeUser());
    renderWithProviders(<EventsScreen />);
    expect(await screen.findByText('No events found')).toBeTruthy();
  });

  describe('[#14] uses the fields the backend returns', () => {
    /** An event shaped like the real list response: no registrations array. */
    function backendEvent(isRegistered: boolean) {
      const { registrations, ...rest } = makeEvent({
        id: 'e9', title: 'Men Breakfast', startTime: '2026-07-04T08:00:00', endTime: '2026-07-04T10:00:00',
        maxCapacity: 10, isRegistered, _count: { registrations: 3 },
      });
      return rest;
    }

    async function renderWith(isRegistered: boolean) {
      api.get.mockResolvedValue(paginated([backendEvent(isRegistered)]));
      setLoggedIn(makeUser({ id: ME }));
      renderWithProviders(<EventsScreen />);
      await screen.findByText('Men Breakfast');
    }

    it('[#14] isRegistered: true shows the registered (Leave) state and the _count spots', async () => {
      await renderWith(true);
      const c = within(card('Men Breakfast'));
      expect(c.getByText(/leave/i)).toBeTruthy();
      expect(c.queryByText(/^register$/i)).toBeNull();
      expect(c.getByText(/3\/10/)).toBeTruthy();
    });

    it('[#14] isRegistered: false shows the Register state and the _count spots', async () => {
      await renderWith(false);
      const c = within(card('Men Breakfast'));
      expect(c.getByText(/^register$/i)).toBeTruthy();
      expect(c.queryByText(/leave/i)).toBeNull();
      expect(c.getByText(/3\/10/)).toBeTruthy();
    });
  });
});

describe('EventsScreen: register / leave', () => {
  it('registers with POST /events/:id/register and flips the button to Leave', async () => {
    await renderAs();
    api.post.mockResolvedValue(ok(null));

    fireEvent.press(within(card('Sunday Service')).getByText('Register'));

    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/events/e1/register'));
    await waitFor(() => expect(within(card('Sunday Service')).getByText('Leave')).toBeTruthy());
  });

  it('leaves with DELETE /events/:id/register and updates the spot count', async () => {
    await renderAs();
    api.delete.mockResolvedValue(ok(null));

    fireEvent.press(within(card('Youth Camp')).getByText('Leave'));

    await waitFor(() => expect(api.delete).toHaveBeenCalledWith('/events/e2/register'));
    await waitFor(() => expect(within(card('Youth Camp')).getByText('Register')).toBeTruthy());
    expect(within(card('Youth Camp')).getByText('1/10 spots')).toBeTruthy();
  });

  it('reverts the optimistic update and alerts when registration fails', async () => {
    await renderAs();
    api.post.mockRejectedValue(apiError(400, 'Event is full'));

    fireEvent.press(within(card('Sunday Service')).getByText('Register'));

    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('Error', 'Event is full'));
    await waitFor(() => expect(within(card('Sunday Service')).getByText('Register')).toBeTruthy());
  });

  it('does not register for a full event', async () => {
    await renderAs();
    fireEvent.press(within(card('Leaders Retreat')).getByText('Full'));
    expect(api.post).not.toHaveBeenCalled();
  });
});

describe('EventsScreen: create', () => {
  it.each(CREATOR_ROLES)('shows the create button for %s', async (role) => {
    await renderAs(role);
    expect(screen.getByTestId('fab')).toBeTruthy();
  });

  it('hides the create button for MEMBER', async () => {
    await renderAs('MEMBER');
    expect(screen.queryByTestId('fab')).toBeNull();
  });

  it('posts a single event with the form values', async () => {
    await renderAs('LEADER');
    api.post.mockResolvedValue(ok({ id: 'new' }));

    fireEvent.press(screen.getByTestId('fab'));
    fireEvent.changeText(getInputByLabel('Title *'), ' Bible Night ');
    fireEvent.changeText(getInputByLabel('Description *'), ' Romans 8 ');
    fireEvent.changeText(getInputByLabel('Location'), ' Room 2 ');
    fireEvent.changeText(getInputByLabel('Max Capacity (optional)'), '25');
    // Open the type picker (shows the current type) and pick Bible Study.
    fireEvent.press(within(screen.getByTestId('modal')).getByText('Service'));
    fireEvent.press(screen.getByText('Bible Study'));
    fireEvent.press(screen.getAllByText('Create Event').at(-1)!);

    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    const [url, payload] = api.post.mock.calls[0];
    expect(url).toBe('/events');
    expect(payload).toEqual({
      title: 'Bible Night', description: 'Romans 8', type: 'BIBLE_STUDY', location: 'Room 2',
      startTime: expect.any(String), endTime: expect.any(String),
      isAllDay: false, isPublic: true, maxCapacity: 25,
    });
    expect(new Date(payload.endTime).getTime()).toBeGreaterThan(new Date(payload.startTime).getTime());
    expect(payload).not.toHaveProperty('recurrence');
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
  });

  it('sends weekly recurrence and shows the computed event count', async () => {
    await renderAs('PASTOR');
    api.post.mockResolvedValue(ok({ id: 'new' }));

    fireEvent.press(screen.getByTestId('fab'));
    fireEvent.changeText(getInputByLabel('Title *'), 'Prayer');
    fireEvent.changeText(getInputByLabel('Description *'), 'Weekly prayer');
    fireEvent.press(screen.getByText('Weekly'));
    fireEvent.press(screen.getByText('Mo'));
    fireEvent.press(screen.getByText('We'));
    fireEvent.press(screen.getByText('Create 8 Events'));

    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(api.post.mock.calls[0][1].recurrence).toEqual({
      type: 'weekly', weekDays: [1, 3], weeksCount: 4, customDates: [],
    });
  });

  it('requires title and description', async () => {
    await renderAs('CHURCH_ADMIN');
    fireEvent.press(screen.getByTestId('fab'));
    fireEvent.press(screen.getAllByText('Create Event').at(-1)!);
    expect(alertSpy).toHaveBeenCalledWith('Error', 'Title and description are required');
    expect(api.post).not.toHaveBeenCalled();
  });

  it('long-press offers delete (and delete-series for recurring events) to creators', async () => {
    await renderAs('SUPER_ADMIN');
    api.delete.mockResolvedValue(ok(null));

    fireEvent(screen.getByText('Leaders Retreat'), 'longPress');

    expect(alertSpy).toHaveBeenCalledWith('Delete Event', 'What would you like to delete?', expect.any(Array));
    const options = alertSpy.mock.calls[0][2];
    expect(options.map((o: { text: string }) => o.text)).toEqual([
      'Cancel', 'Delete This Event', 'Delete Entire Series',
    ]);
    await act(async () => {
      await options[2].onPress();
    });
    expect(api.delete).toHaveBeenCalledWith('/events/series/series-1');
  });

  it('long-press does nothing for members', async () => {
    await renderAs('MEMBER');
    fireEvent(screen.getByText('Leaders Retreat'), 'longPress');
    expect(alertSpy).not.toHaveBeenCalled();
  });
});
