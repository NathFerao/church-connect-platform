import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import MoreScreen from '../../src/screens/MoreScreen';
import { useAuthStore } from '../../src/stores/auth.store';
import apiModule from '../../src/services/api';
import type { MockApi } from '../helpers/apiMock';
import { renderWithProviders, resetStores, setLoggedIn } from '../helpers/render';
import { makeChurch, makeUser, ok } from '../helpers/fixtures';

jest.mock('../../src/services/api', () => require('../helpers/apiMock'));
const api = apiModule as unknown as MockApi;

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

beforeEach(() => {
  resetStores();
  setLoggedIn(makeUser({ role: 'CHURCH_ADMIN' }), makeChurch({ name: 'Grace Chapel' }));
});

describe('MoreScreen', () => {
  it('shows the profile card with role and church', () => {
    renderWithProviders(<MoreScreen />);
    expect(screen.getByText('Jane Doe')).toBeTruthy();
    expect(screen.getByText('jane@example.com')).toBeTruthy();
    expect(screen.getByText('Church Admin  ·  Grace Chapel')).toBeTruthy();
    expect(screen.getByText('JD')).toBeTruthy();
  });

  it('navigates to Members and Settings', () => {
    renderWithProviders(<MoreScreen />);
    fireEvent.press(screen.getByText('Members Directory'));
    expect(mockNavigate).toHaveBeenCalledWith('Members');
    fireEvent.press(screen.getByText('Settings & Profile'));
    expect(mockNavigate).toHaveBeenCalledWith('Settings');
    fireEvent.press(screen.getByText('Jane Doe'));
    expect(mockNavigate).toHaveBeenLastCalledWith('Settings');
  });

  describe('[#13] Church Settings entry', () => {
    it.each(['CHURCH_ADMIN', 'SUPER_ADMIN'])('[#13] %s sees "Church Settings" and it opens ChurchSettings', (role) => {
      setLoggedIn(makeUser({ role }), makeChurch());
      renderWithProviders(<MoreScreen />);

      fireEvent.press(screen.getByText(/church settings/i));
      expect(mockNavigate).toHaveBeenCalledWith('ChurchSettings');
    });

    it.each(['MEMBER', 'LEADER', 'PASTOR'])('[#13] %s does not see "Church Settings"', (role) => {
      setLoggedIn(makeUser({ role }), makeChurch());
      renderWithProviders(<MoreScreen />);
      expect(screen.queryByText(/church settings/i)).toBeNull();
    });
  });

  it('[#27] Sign Out asks for confirmation and only logs out after confirming', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    api.post.mockResolvedValue(ok(null));
    renderWithProviders(<MoreScreen />);

    fireEvent.press(screen.getByText('Sign Out'));

    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(api.post).not.toHaveBeenCalled();
    expect(useAuthStore.getState().token).not.toBeNull();

    const buttons: { text?: string; style?: string; onPress?: () => unknown }[] = alertSpy.mock.calls[0][2] ?? [];
    const confirm =
      buttons.find((b) => b.style === 'destructive') ??
      buttons.find((b) => b.style !== 'cancel' && /sign out|log ?out|yes|confirm/i.test(b.text ?? ''));
    expect(confirm?.onPress).toBeDefined();

    await act(async () => {
      await confirm!.onPress!();
    });
    await waitFor(() => expect(useAuthStore.getState().token).toBeNull());
    expect(api.post).toHaveBeenCalledWith('/auth/logout');
  });
});

describe('MoreScreen: admin entries', () => {
  it.each(['CHURCH_ADMIN', 'SUPER_ADMIN'])('%s sees "Manage Members" and it opens ManageMembers', (role) => {
    setLoggedIn(makeUser({ role }), makeChurch());
    renderWithProviders(<MoreScreen />);
    fireEvent.press(screen.getByText('Manage Members'));
    expect(mockNavigate).toHaveBeenCalledWith('ManageMembers');
  });

  it.each(['MEMBER', 'LEADER', 'PASTOR'])('%s does not see "Manage Members"', (role) => {
    setLoggedIn(makeUser({ role }), makeChurch());
    renderWithProviders(<MoreScreen />);
    expect(screen.queryByText('Manage Members')).toBeNull();
  });

  it('only SUPER_ADMIN sees "All Churches"', () => {
    setLoggedIn(makeUser({ role: 'SUPER_ADMIN' }), makeChurch());
    renderWithProviders(<MoreScreen />);
    fireEvent.press(screen.getByText('All Churches'));
    expect(mockNavigate).toHaveBeenCalledWith('Churches');
  });

  it.each(['CHURCH_ADMIN', 'PASTOR', 'LEADER', 'MEMBER'])('%s does not see "All Churches"', (role) => {
    setLoggedIn(makeUser({ role }), makeChurch());
    renderWithProviders(<MoreScreen />);
    expect(screen.queryByText('All Churches')).toBeNull();
  });
});
