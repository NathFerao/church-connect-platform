import React from 'react';
import { FlatList } from 'react-native';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import AnnouncementsScreen from '../../src/screens/AnnouncementsScreen';
import PrayersScreen from '../../src/screens/PrayersScreen';
import TestimoniesScreen from '../../src/screens/TestimoniesScreen';
import EventsScreen from '../../src/screens/EventsScreen';
import MembersScreen from '../../src/screens/MembersScreen';
import apiModule from '../../src/services/api';
import type { MockApi } from '../helpers/apiMock';
import { renderWithProviders, resetStores, setLoggedIn } from '../helpers/render';
import { makeUser, ok, pageOf } from '../helpers/fixtures';

jest.mock('../../src/services/api', () => require('../helpers/apiMock'));
const api = apiModule as unknown as MockApi;

type PageResponse = ReturnType<typeof pageOf>;

const pageParam = (url: string) => Number(/[?&]page=(\d+)/.exec(url)?.[1]);
const urls = () => api.get.mock.calls.map((c) => c[0] as string);

/**
 * Answers page N of a list from `pages[N - 1]`. Pages are kept short (FlatList only renders
 * its first ~10 rows in tests), so `total` can be passed to stand for a bigger list.
 */
function servePages<T>(pages: T[][], total = pages.reduce((n, p) => n + p.length, 0)) {
  api.get.mockImplementation(async (url: string) => {
    const page = pageParam(url);
    return pageOf(pages[page - 1] ?? [], page, pages.length, total);
  });
}

/** Fires FlatList's onEndReached, as scrolling near the bottom does. */
async function scrollToEnd() {
  await act(async () => {
    screen.UNSAFE_getByType(FlatList).props.onEndReached?.({ distanceFromEnd: 0 });
  });
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

beforeEach(() => {
  resetStores();
  setLoggedIn(makeUser());
});

// ── Announcements ────────────────────────────────────────────────────────────

const announcement = (n: number) => ({
  id: `a${n}`, title: `Announcement ${n}`, content: `Body ${n}`, priority: 'LOW',
  createdAt: '2026-03-01T12:00:00.000Z', author: { firstName: 'Pat', lastName: 'Smith' },
});
const range = <T,>(from: number, to: number, make: (n: number) => T) =>
  Array.from({ length: to - from + 1 }, (_, i) => make(from + i));

describe('AnnouncementsScreen paging', () => {
  it('requests page=2 on reaching the end, shows a footer spinner, and appends', async () => {
    servePages([range(1, 3, announcement), range(4, 5, announcement)]);
    renderWithProviders(<AnnouncementsScreen />);
    await screen.findByText('Announcement 1');
    expect(urls()).toEqual(['/announcements?limit=20&page=1']);
    expect(screen.queryByTestId('list-footer-spinner')).toBeNull();

    const page2 = deferred<PageResponse>();
    api.get.mockImplementationOnce(() => page2.promise);
    await scrollToEnd();
    expect(urls()).toEqual(['/announcements?limit=20&page=1', '/announcements?limit=20&page=2']);
    expect(screen.getByTestId('list-footer-spinner')).toBeTruthy();

    // A second onEndReached while page 2 is loading does not fire another request.
    await scrollToEnd();
    expect(api.get).toHaveBeenCalledTimes(2);

    await act(async () => { page2.resolve(pageOf(range(4, 5, announcement), 2, 2, 5)); });
    expect(screen.getByText('Announcement 1')).toBeTruthy();
    expect(screen.getByText('Announcement 5')).toBeTruthy();
    expect(screen.UNSAFE_getByType(FlatList).props.data.map((a: { id: string }) => a.id))
      .toEqual(['a1', 'a2', 'a3', 'a4', 'a5']);
    expect(screen.queryByTestId('list-footer-spinner')).toBeNull();

    // Last page reached: no page 3.
    await scrollToEnd();
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it('pull-to-refresh goes back to page 1', async () => {
    servePages([range(1, 3, announcement), range(4, 5, announcement)]);
    renderWithProviders(<AnnouncementsScreen />);
    await screen.findByText('Announcement 1');
    await scrollToEnd();
    await screen.findByText('Announcement 5');

    await act(async () => {
      await screen.UNSAFE_getByType(FlatList).props.refreshControl.props.onRefresh();
    });
    expect(urls().at(-1)).toBe('/announcements?limit=20&page=1');
    expect(screen.queryByText('Announcement 5')).toBeNull();
    expect(screen.getByText('Announcement 3')).toBeTruthy();
  });
});

// ── Prayers: toggling works on items from later pages ───────────────────────

const prayer = (n: number) => ({
  id: `p${n}`, title: `Prayer ${n}`, description: `Need ${n}`, category: 'OTHER', status: 'OPEN',
  createdAt: '2026-03-01T12:00:00.000Z', requester: { firstName: 'Sam', lastName: 'Lee' },
  _count: { prayers: 2 }, hasPrayed: false,
});

describe('PrayersScreen paging', () => {
  it('praying for an item from page 2 updates it in place without refetching', async () => {
    servePages([range(1, 3, prayer), range(21, 22, prayer)]);
    api.post.mockResolvedValue(ok(null));
    renderWithProviders(<PrayersScreen />);
    await screen.findByText('Prayer 1');
    await scrollToEnd();
    await screen.findByText('Prayer 22');

    const hidden = { includeHiddenElements: true };
    const card = () => screen.getAllByTestId('card', hidden).find((c) => within(c).queryByText('Prayer 22', hidden))!;
    fireEvent.press(within(card()).getByTestId('icon-button', hidden));

    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/prayers/p22/pray'));
    await waitFor(() => expect(within(card()).getByText('3', hidden)).toBeTruthy());
    expect(within(card()).getByText('hands-pray', hidden)).toBeTruthy();
    expect(screen.getByText('Prayer 1')).toBeTruthy(); // page 1 still there
    expect(api.get).toHaveBeenCalledTimes(2);
  });
});

// ── Testimonies: publishing works in place on paged lists ───────────────────

const testimony = (n: number, extra: Record<string, unknown> = {}) => ({
  id: `t${n}`, title: `Testimony ${n}`, content: `Story ${n}`, category: 'OTHER',
  isApproved: true, isPublished: true, createdAt: '2026-03-01T12:00:00.000Z',
  authorId: 'someone', author: { id: 'someone', firstName: 'Kim', lastName: 'Ng' }, ...extra,
});

describe('TestimoniesScreen paging', () => {
  it('publishing a draft from page 2 updates it in place and keeps both pages', async () => {
    const draft = testimony(21, {
      isPublished: false, authorId: 'user-1', author: { id: 'user-1', firstName: 'Jane', lastName: 'Doe' },
    });
    servePages([range(1, 3, (n) => testimony(n)), [draft]]);
    api.put.mockResolvedValue(ok({ ...draft, isPublished: true }));
    renderWithProviders(<TestimoniesScreen />);
    await screen.findByText('Testimony 1');
    await scrollToEnd();
    await screen.findByText('Testimony 21');

    fireEvent.press(screen.getByText('Publish'));

    await waitFor(() => expect(api.put).toHaveBeenCalledWith('/testimonies/t21', { isPublished: true }));
    await waitFor(() => expect(screen.queryByText('Only you can see this draft')).toBeNull());
    expect(screen.getByText('Testimony 1')).toBeTruthy();
    expect(screen.getByText('Testimony 21')).toBeTruthy();
    expect(api.get).toHaveBeenCalledTimes(2);
  });
});

// ── Events: sort params on every page, month grouping across pages ──────────

const event = (id: string, title: string, startTime: string, extra: Record<string, unknown> = {}) => ({
  id, title, description: 'd', type: 'SERVICE', location: null,
  startTime, endTime: startTime.replace('T09', 'T10'), isAllDay: false, isPublic: true,
  maxCapacity: null, recurrenceGroupId: null, isRegistered: false, _count: { registrations: 0 }, ...extra,
});

describe('EventsScreen paging', () => {
  const page1 = [
    event('e1', 'May Service', '2026-05-03T09:00:00'),
    event('e2', 'June Service A', '2026-06-07T09:00:00'),
  ];
  const page2 = [
    event('e3', 'June Service B', '2026-06-14T09:00:00'),
    event('e4', 'July Service', '2026-07-05T09:00:00'),
  ];

  it('keeps sortBy=startTime&sortOrder=asc on page 2 and one header per month across pages', async () => {
    servePages([page1, page2]);
    renderWithProviders(<EventsScreen />);
    await screen.findByText('May Service');

    await scrollToEnd();
    await screen.findByText('July Service');

    expect(urls()).toEqual([
      '/events?limit=20&page=1&sortBy=startTime&sortOrder=asc',
      '/events?limit=20&page=2&sortBy=startTime&sortOrder=asc',
    ]);
    expect(screen.getAllByText('June 2026')).toHaveLength(1);
    expect(screen.getByText('May 2026')).toBeTruthy();
    expect(screen.getByText('July 2026')).toBeTruthy();
    expect(screen.getByText('June Service A')).toBeTruthy();
    expect(screen.getByText('June Service B')).toBeTruthy();
  });

  it('registering for an event from page 2 updates it in place', async () => {
    servePages([page1, page2]);
    api.post.mockResolvedValue(ok(null));
    renderWithProviders(<EventsScreen />);
    await screen.findByText('May Service');
    await scrollToEnd();
    await screen.findByText('July Service');

    const card = screen.getAllByTestId('card').find((c) => within(c).queryByText('July Service'))!;
    fireEvent.press(within(card).getByText('Register'));

    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/events/e4/register'));
    await waitFor(() => expect(within(card).getByText('Leave')).toBeTruthy());
    expect(screen.getByText('May Service')).toBeTruthy();
    expect(api.get).toHaveBeenCalledTimes(2);
  });
});

// ── Members: search and role go to the server ────────────────────────────────

const member = (id: string, firstName: string, lastName: string, role: string) => ({
  id, firstName, lastName, role, email: `${firstName.toLowerCase()}@church.org`, isActive: true, avatarUrl: null,
});

describe('MembersScreen paging and server filters', () => {
  const everyone = [
    member('m1', 'Alice', 'Brown', 'MEMBER'),
    member('m2', 'Bob', 'Carter', 'LEADER'),
    member('m3', 'Cara', 'Diaz', 'PASTOR'),
  ];

  /** A server that applies search and role the way the backend does. */
  function serveMembers() {
    api.get.mockImplementation(async (url: string) => {
      const query = new URLSearchParams(url.split('?')[1]);
      const search = (query.get('search') ?? '').toLowerCase();
      const role = query.get('role');
      const list = everyone.filter((m) =>
        (!role || m.role === role) &&
        (!search || [m.firstName, m.lastName, m.email].some((f) => f.toLowerCase().includes(search)))
      );
      return pageOf(list, 1, 1, list.length);
    });
  }

  afterEach(() => {
    jest.useRealTimers();
  });

  it('sends the role filter as a query param and starts again from page 1', async () => {
    serveMembers();
    renderWithProviders(<MembersScreen />);
    await screen.findByText('Alice Brown');
    expect(urls()).toEqual(['/users/church-members?limit=20&page=1']);

    fireEvent.press(screen.getAllByText('Pastor')[0]);

    await waitFor(() =>
      expect(urls().at(-1)).toBe('/users/church-members?limit=20&page=1&role=PASTOR')
    );
    await waitFor(() => expect(screen.queryByText('Alice Brown')).toBeNull());
    expect(screen.getByText('Cara Diaz')).toBeTruthy();

    fireEvent.press(screen.getAllByText('All')[0]);
    await waitFor(() => expect(urls().at(-1)).toBe('/users/church-members?limit=20&page=1'));
  });

  it('debounces the search by about 300 ms and sends it as a query param', async () => {
    jest.useFakeTimers();
    serveMembers();
    renderWithProviders(<MembersScreen />);
    await screen.findByText('Alice Brown');

    const input = screen.getByPlaceholderText('Search by name or email');
    fireEvent.changeText(input, 'c');
    fireEvent.changeText(input, 'ca');
    fireEvent.changeText(input, 'Car ');

    await act(async () => { jest.advanceTimersByTime(250); });
    expect(api.get).toHaveBeenCalledTimes(1); // still waiting

    await act(async () => { jest.advanceTimersByTime(100); });
    expect(api.get).toHaveBeenCalledTimes(2); // one request for the settled text
    expect(urls().at(-1)).toBe('/users/church-members?limit=20&page=1&search=Car');
  });

  it('sends search and role together, encoded', async () => {
    serveMembers();
    renderWithProviders(<MembersScreen />);
    await screen.findByText('Alice Brown');

    fireEvent.press(screen.getAllByText('Leader')[0]);
    fireEvent.changeText(screen.getByPlaceholderText('Search by name or email'), 'bob@church');

    await waitFor(() =>
      expect(urls().at(-1)).toBe('/users/church-members?limit=20&page=1&search=bob%40church&role=LEADER')
    );
    expect(await screen.findByText('Bob Carter')).toBeTruthy();
  });

  it('loads the next page of members on reaching the end and shows the server total', async () => {
    const many = range(1, 5, (n) => member(`m${n}`, `Person${n}`, 'Test', 'MEMBER'));
    const page2 = deferred<PageResponse>();
    api.get
      .mockResolvedValueOnce(pageOf(many.slice(0, 3), 1, 2, 5))
      .mockImplementationOnce(() => page2.promise);
    renderWithProviders(<MembersScreen />);
    await screen.findByText('Person1 Test');

    await scrollToEnd();
    expect(urls().at(-1)).toBe('/users/church-members?limit=20&page=2');
    // While more pages remain, the count is the server total rather than the 3 loaded.
    expect(screen.getByText('5 members')).toBeTruthy();

    await act(async () => { page2.resolve(pageOf(many.slice(3), 2, 2, 5)); });
    expect(screen.getByText('Person5 Test')).toBeTruthy();
    expect(screen.getByText('5 members')).toBeTruthy();
    expect(api.get).toHaveBeenCalledTimes(2);
  });
});
