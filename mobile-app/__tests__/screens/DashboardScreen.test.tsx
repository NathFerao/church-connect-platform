import React from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import DashboardScreen from '../../src/screens/DashboardScreen';
import apiModule from '../../src/services/api';
import type { MockApi } from '../helpers/apiMock';
import { renderWithProviders, resetStores, setLoggedIn } from '../helpers/render';
import { makeChurch, makeUser, paginated } from '../helpers/fixtures';

jest.mock('../../src/services/api', () => require('../helpers/apiMock'));
const api = apiModule as unknown as MockApi;

const TOTALS: Record<string, number> = {
  '/announcements?limit=1': 7,
  '/prayers?limit=1': 12,
  '/events?limit=1': 3,
  '/testimonies?limit=1': 5,
  '/users/church-members?limit=1': 42,
};

beforeEach(() => {
  resetStores();
  api.get.mockImplementation(async (url: string) => paginated([{ id: 'x' }], TOTALS[url] ?? 0));
});

describe('DashboardScreen', () => {
  it('greets the user with church and role', async () => {
    setLoggedIn(makeUser({ role: 'PASTOR' }), makeChurch({ name: 'Grace Chapel' }));
    renderWithProviders(<DashboardScreen />);

    expect(screen.getByText('Welcome, Jane')).toBeTruthy();
    expect(screen.getByText('Pastor')).toBeTruthy();
    expect(screen.getByText('Grace Chapel')).toBeTruthy(); // shown once, as the header subtitle
    // one request per dashboard stat, plus the birthdays request
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(6));
  });

  it('shows pagination.total from each list endpoint as the stat counts', async () => {
    setLoggedIn(makeUser(), makeChurch());
    renderWithProviders(<DashboardScreen />);

    expect(await screen.findByText('12')).toBeTruthy();
    expect(screen.getByText('7')).toBeTruthy();
    expect(screen.getByText('3')).toBeTruthy();
    expect(screen.getByText('5')).toBeTruthy();
    expect(screen.getByText('42')).toBeTruthy();
    expect(screen.getByText('Members')).toBeTruthy();
    for (const url of Object.keys(TOTALS)) expect(api.get).toHaveBeenCalledWith(url);
  });

  it('keeps zero counts when the API fails', async () => {
    api.get.mockRejectedValue(new Error('offline'));
    setLoggedIn(makeUser(), makeChurch());
    renderWithProviders(<DashboardScreen />);

    await waitFor(() => expect(screen.getByText('No announcements yet.')).toBeTruthy());
    expect(screen.getAllByText('0')).toHaveLength(5);
  });

  it('a failing endpoint only zeroes its own stat', async () => {
    api.get.mockImplementation(async (url: string) => {
      if (url.startsWith('/users/church-members')) throw new Error('forbidden');
      return paginated([{ id: 'x' }], TOTALS[url] ?? 0);
    });
    setLoggedIn(makeUser(), makeChurch());
    renderWithProviders(<DashboardScreen />);

    expect(await screen.findByText('12')).toBeTruthy();
    expect(screen.getByText('7')).toBeTruthy();
    expect(screen.getAllByText('0')).toHaveLength(1); // members only
  });

  it('shows the latest announcement and links to the Announcements tab', async () => {
    api.get.mockImplementation(async (url: string) =>
      url.startsWith('/announcements')
        ? paginated([{ id: 'a1', title: 'Picnic on Sunday', content: 'Bring a dish' }], 7)
        : paginated([], TOTALS[url] ?? 0)
    );
    const navigation = { navigate: jest.fn() };
    setLoggedIn(makeUser(), makeChurch());
    renderWithProviders(<DashboardScreen navigation={navigation} />);

    expect(await screen.findByText('Picnic on Sunday')).toBeTruthy();
    expect(screen.getByText('Bring a dish')).toBeTruthy();
    fireEvent.press(screen.getByText('View all announcements →'));
    expect(navigation.navigate).toHaveBeenCalledWith('Announcements');
  });
});
