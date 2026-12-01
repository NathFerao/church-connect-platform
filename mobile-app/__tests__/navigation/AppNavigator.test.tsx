import React from 'react';
import { Linking } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import AppNavigator from '../../src/navigation/AppNavigator';
import apiModule from '../../src/services/api';
import type { MockApi } from '../helpers/apiMock';
import { getInputByLabel, renderWithProviders, resetStores } from '../helpers/render';
import { makeChurch, makeUser, ok, paginated } from '../helpers/fixtures';

jest.mock('../../src/services/api', () => require('../helpers/apiMock'));
const api = apiModule as unknown as MockApi;
const store = (SecureStore as any).__store as Map<string, string>;

/** Answers /auth/profile with `profile` and every list endpoint with an empty page. */
function mockBackend(profile: unknown) {
  api.get.mockImplementation(async (url: string) => {
    if (url.startsWith('/auth/profile')) return ok(profile);
    return paginated([]);
  });
}

beforeEach(() => {
  store.clear();
  resetStores();
});

describe('AppNavigator', () => {
  it('shows the Login screen of the auth stack when there is no token', async () => {
    renderWithProviders(<AppNavigator />);

    expect(await screen.findByText('Sign in to your community')).toBeTruthy();
    expect(screen.getByText('Continue with Google')).toBeTruthy();
    expect(screen.queryByText('Not Yet Assigned')).toBeNull();
    expect(api.get).not.toHaveBeenCalled();
  });

  it('shows the Unassigned screen for a token whose user has no churchId', async () => {
    const user = makeUser({ churchId: null, email: 'new@example.com' });
    store.set('auth_token', 'tok');
    store.set('auth_user', JSON.stringify(user));
    store.set('auth_church', 'null');
    mockBackend(user);

    renderWithProviders(<AppNavigator />);

    expect(await screen.findByText('Not Yet Assigned')).toBeTruthy();
    expect(screen.getByText('new@example.com')).toBeTruthy();
    expect(screen.queryByText('Sign in to your community')).toBeNull();
  });

  it('shows the main tabs for a token whose user has a churchId', async () => {
    const user = makeUser();
    store.set('auth_token', 'tok');
    store.set('auth_user', JSON.stringify(user));
    store.set('auth_church', JSON.stringify(makeChurch()));
    mockBackend({ ...user, church: makeChurch() });

    renderWithProviders(<AppNavigator />);

    expect(await screen.findByText('Welcome, Jane')).toBeTruthy();
    for (const tab of ['Dashboard', 'Announcements', 'Prayers', 'Testimonies', 'Events', 'More']) {
      expect(screen.getAllByText(tab).length).toBeGreaterThan(0);
    }
    expect(screen.queryByText('Not Yet Assigned')).toBeNull();
  });

  it('returns to the Login screen after signing out from the Unassigned screen', async () => {
    const user = makeUser({ churchId: null });
    store.set('auth_token', 'tok');
    store.set('auth_user', JSON.stringify(user));
    mockBackend(user);
    api.post.mockResolvedValue(ok(null));

    renderWithProviders(<AppNavigator />);
    fireEvent.press(await screen.findByText('Sign Out'));

    await waitFor(() => expect(screen.getByText('Sign in to your community')).toBeTruthy());
    expect(api.post).toHaveBeenCalledWith('/auth/logout');
    expect(store.size).toBe(0);
  });

  describe('[#25] password-reset links open ResetPassword', () => {
    const RESET_LINK = 'https://church-connect-platform.vercel.app/reset-password?token=abc123';

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('[#25] opens ResetPassword with the link token when signed out', async () => {
      jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(RESET_LINK);
      api.post.mockResolvedValue(ok(null));

      renderWithProviders(<AppNavigator />);

      expect(await screen.findByText('Enter your new password below.')).toBeTruthy();
      expect(screen.queryByText('Sign in to your community')).toBeNull();

      fireEvent.changeText(getInputByLabel('New Password'), 'newpassword1');
      fireEvent.changeText(getInputByLabel('Confirm New Password'), 'newpassword1');
      fireEvent.press(screen.getByText('Set New Password'));
      await waitFor(() =>
        expect(api.post).toHaveBeenCalledWith('/auth/reset-password', { token: 'abc123', newPassword: 'newpassword1' })
      );
    });

    it('[#25] ignores a reset link when signed in and shows the main tabs', async () => {
      jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(RESET_LINK);
      const user = makeUser();
      store.set('auth_token', 'tok');
      store.set('auth_user', JSON.stringify(user));
      store.set('auth_church', JSON.stringify(makeChurch()));
      mockBackend({ ...user, church: makeChurch() });

      renderWithProviders(<AppNavigator />);

      expect(await screen.findByText('Welcome, Jane')).toBeTruthy();
      expect(screen.queryByText('Enter your new password below.')).toBeNull();
    });

    it('[#25] leaves the Google OAuth callback to the Login screen', async () => {
      jest.spyOn(Linking, 'getInitialURL').mockResolvedValue('churchconnect://auth/callback?token=jwt');

      renderWithProviders(<AppNavigator />);

      expect(await screen.findByText('Sign in to your community')).toBeTruthy();
    });
  });
});
