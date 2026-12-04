import React from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import SettingsScreen from '../../src/screens/SettingsScreen';
import { useAuthStore } from '../../src/stores/auth.store';
import apiModule from '../../src/services/api';
import type { MockApi } from '../helpers/apiMock';
import { makeNavigation, renderWithProviders, resetStores, setLoggedIn } from '../helpers/render';
import { makeChurch, makeUser, ok } from '../helpers/fixtures';

jest.mock('../../src/services/api', () => require('../helpers/apiMock'));
// The native picker cannot run in Jest; the mock exposes its onChange so tests can pick a date.
jest.mock('@react-native-community/datetimepicker', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: (props: { onChange: unknown }) => React.createElement(View, { testID: 'birth-picker', onChange: props.onChange }),
  };
});

const api = apiModule as unknown as MockApi;

const renderSettings = (userOverrides: Partial<ReturnType<typeof makeUser>> = {}) => {
  setLoggedIn(makeUser({ role: 'MEMBER', phone: null, bio: null, ...userOverrides }), makeChurch());
  const navigation = makeNavigation();
  return renderWithProviders(
    <SettingsScreen navigation={navigation} route={{ key: 'Settings', name: 'Settings' } as any} />
  );
};

const pickDate = (date: Date) => {
  fireEvent.press(screen.getByLabelText('Birthday'));
  const picker = screen.getByTestId('birth-picker');
  act(() => {
    (picker.props.onChange as (e: { type: string }, d?: Date) => void)({ type: 'set' }, date);
  });
};

beforeEach(() => {
  resetStores();
  api.put.mockReset();
});

describe('SettingsScreen: birthday', () => {
  it('shows the saved birthday in a readable form', () => {
    renderSettings({ birthDate: '1990-06-15' });
    expect(screen.getByDisplayValue('Jun 15, 1990')).toBeTruthy();
  });

  it('opens the picker when the birthday field is tapped anywhere on it', () => {
    renderSettings({ birthDate: '1990-06-15' });
    expect(screen.queryByTestId('birth-picker')).toBeNull();

    fireEvent.press(screen.getByDisplayValue('Jun 15, 1990'));

    expect(screen.getByTestId('birth-picker')).toBeTruthy();
  });

  it('asks older sessions to sign in again and does not open the picker', () => {
    renderSettings();
    expect(screen.getByText('Sign out and sign in again to add your birthday.')).toBeTruthy();
    expect(screen.queryByTestId('birth-picker')).toBeNull();
  });

  it('saves a picked birthday as YYYY-MM-DD with the profile', async () => {
    renderSettings({ birthDate: null });
    api.put.mockResolvedValue(ok(makeUser({ birthDate: '1991-07-16' })));

    pickDate(new Date(1991, 6, 16));
    expect(screen.getByDisplayValue('Jul 16, 1991')).toBeTruthy();
    fireEvent.press(screen.getByText('Save Changes'));

    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith('/users/profile', expect.objectContaining({ birthDate: '1991-07-16' }))
    );
    await waitFor(() => expect(useAuthStore.getState().user?.birthDate).toBe('1991-07-16'));
  });

  it('keeps an existing birthday when the profile is saved without changing it', async () => {
    renderSettings({ birthDate: '1990-06-15' });
    api.put.mockResolvedValue(ok(makeUser({ birthDate: '1990-06-15' })));

    fireEvent.press(screen.getByText('Save Changes'));

    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith('/users/profile', expect.objectContaining({ birthDate: '1990-06-15' }))
    );
  });

  it('sends null when the birthday is removed', async () => {
    renderSettings({ birthDate: '1990-06-15' });
    api.put.mockResolvedValue(ok(makeUser({ birthDate: null })));

    fireEvent.press(screen.getByText('Remove birthday'));
    fireEvent.press(screen.getByText('Save Changes'));

    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith('/users/profile', expect.objectContaining({ birthDate: null }))
    );
  });

  it('leaves the birthday out of the request for sessions that predate the field', async () => {
    renderSettings();
    api.put.mockResolvedValue(ok(makeUser()));

    fireEvent.press(screen.getByText('Save Changes'));

    await waitFor(() => expect(api.put).toHaveBeenCalled());
    const [, body] = api.put.mock.calls[0];
    expect(body).not.toHaveProperty('birthDate');
  });
});
