import React from 'react';
import { screen, waitFor } from '@testing-library/react-native';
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
    expect(screen.getAllByText('Grace Chapel').length).toBe(2); // welcome card + church card
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(4));
  });

  it('shows pagination.total from each list endpoint as the stat counts', async () => {
    setLoggedIn(makeUser(), makeChurch());
    renderWithProviders(<DashboardScreen />);

    expect(await screen.findByText('12')).toBeTruthy();
    expect(screen.getByText('7')).toBeTruthy();
    expect(screen.getByText('3')).toBeTruthy();
    expect(screen.getByText('5')).toBeTruthy();
    for (const url of Object.keys(TOTALS)) expect(api.get).toHaveBeenCalledWith(url);
  });

  it('keeps zero counts when the API fails', async () => {
    api.get.mockRejectedValue(new Error('offline'));
    setLoggedIn(makeUser(), makeChurch());
    renderWithProviders(<DashboardScreen />);

    await waitFor(() => expect(api.get).toHaveBeenCalled());
    expect(screen.getAllByText('0')).toHaveLength(4);
  });
});
