import React from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import SettingsScreen from '../../src/screens/SettingsScreen';
import { useAuthStore } from '../../src/stores/auth.store';
import { useThemeStore } from '../../src/stores/theme.store';
import apiModule from '../../src/services/api';
import type { MockApi } from '../helpers/apiMock';
import {
  getInputByLabel, makeNavigation, renderWithProviders, resetStores, setLoggedIn,
} from '../helpers/render';
import { apiError, makeChurch, makeUser, ok } from '../helpers/fixtures';

jest.mock('../../src/services/api', () => require('../helpers/apiMock'));
const api = apiModule as unknown as MockApi;

let alertSpy: jest.SpyInstance;
let navigation: ReturnType<typeof makeNavigation>;

function renderSettings(role = 'MEMBER', userOverrides = {}) {
  setLoggedIn(makeUser({ role, phone: '555-0100', bio: 'Hello', ...userOverrides }), makeChurch());
  navigation = makeNavigation();
  return renderWithProviders(
    <SettingsScreen navigation={navigation} route={{ key: 'Settings', name: 'Settings' } as any} />
  );
}

beforeEach(async () => {
  resetStores();
  await AsyncStorage.clear();
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

describe('SettingsScreen: header', () => {
  it('shows the user, role and church', () => {
    renderSettings('LEADER');
    expect(screen.getByText('Jane Doe')).toBeTruthy();
    expect(screen.getByText('Leader  ·  Grace Chapel')).toBeTruthy();
    expect(screen.getByText('jane@example.com')).toBeTruthy();
  });

  it.each(['SUPER_ADMIN', 'CHURCH_ADMIN'])('shows the Church Settings shortcut to %s', (role) => {
    renderSettings(role);
    fireEvent.press(screen.getByText('Church Settings'));
    expect(navigation.navigate).toHaveBeenCalledWith('ChurchSettings');
  });

  it.each(['PASTOR', 'LEADER', 'MEMBER'])('hides the Church Settings shortcut from %s', (role) => {
    renderSettings(role);
    expect(screen.queryByText('Church Settings')).toBeNull();
  });
});

describe('SettingsScreen: profile', () => {
  it('prefills the form from the stored user', () => {
    renderSettings();
    expect(getInputByLabel('First Name').props.value).toBe('Jane');
    expect(getInputByLabel('Phone (optional)').props.value).toBe('555-0100');
    expect(getInputByLabel('Bio (optional)').props.value).toBe('Hello');
  });

  it('PUTs /users/profile and stores the returned user', async () => {
    renderSettings();
    const saved = makeUser({ firstName: 'Janet', phone: '555-0199', bio: 'Hello' });
    api.put.mockResolvedValue(ok(saved));

    fireEvent.changeText(getInputByLabel('First Name'), ' Janet ');
    fireEvent.changeText(getInputByLabel('Phone (optional)'), ' 555-0199 ');
    fireEvent.press(screen.getByText('Save Changes'));

    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('Saved', 'Your profile has been updated'));
    expect(api.put).toHaveBeenCalledWith('/users/profile', {
      firstName: 'Janet', lastName: 'Doe', phone: '555-0199', bio: 'Hello',
    });
    expect(useAuthStore.getState().user?.firstName).toBe('Janet');
  });

  it('requires first and last name', () => {
    renderSettings();
    fireEvent.changeText(getInputByLabel('Last Name'), '  ');
    fireEvent.press(screen.getByText('Save Changes'));
    expect(alertSpy).toHaveBeenCalledWith('Error', 'First and last name are required');
    expect(api.put).not.toHaveBeenCalled();
  });

  it('shows the server error when saving fails', async () => {
    renderSettings();
    api.put.mockRejectedValue(apiError(400, 'Invalid phone'));
    fireEvent.press(screen.getByText('Save Changes'));
    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('Error', 'Invalid phone'));
  });

  it('[#22] clearing phone and bio sends values that clear them on the server', async () => {
    renderSettings();
    api.put.mockResolvedValue(ok(makeUser({ phone: null, bio: null })));

    fireEvent.changeText(getInputByLabel('Phone (optional)'), '');
    fireEvent.changeText(getInputByLabel('Bio (optional)'), '   ');
    fireEvent.press(screen.getByText('Save Changes'));

    await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1));
    const [url, payload] = api.put.mock.calls[0];
    expect(url).toBe('/users/profile');
    expect(payload).toHaveProperty('phone');
    expect(payload).toHaveProperty('bio');
    expect(['', null]).toContain(payload.phone);
    expect(['', null]).toContain(payload.bio);
  });
});

describe('SettingsScreen: password', () => {
  it('PUTs current and new password to /users/profile', async () => {
    renderSettings();
    api.put.mockResolvedValue(ok(makeUser()));

    fireEvent.press(screen.getByText('Password'));
    fireEvent.changeText(getInputByLabel('Current Password'), 'oldpass12');
    fireEvent.changeText(getInputByLabel('New Password'), 'newpass123');
    fireEvent.changeText(getInputByLabel('Confirm New Password'), 'newpass123');
    fireEvent.press(screen.getByText('Update Password'));

    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('Done', 'Password changed successfully'));
    expect(api.put).toHaveBeenCalledWith('/users/profile', {
      currentPassword: 'oldpass12', newPassword: 'newpass123',
    });
  });

  it('validates the new password before calling the API', () => {
    renderSettings();
    fireEvent.press(screen.getByText('Password'));
    fireEvent.changeText(getInputByLabel('Current Password'), 'oldpass12');
    fireEvent.changeText(getInputByLabel('New Password'), 'newpass123');
    fireEvent.changeText(getInputByLabel('Confirm New Password'), 'different1');
    fireEvent.press(screen.getByText('Update Password'));
    expect(alertSpy).toHaveBeenCalledWith('Error', 'New passwords do not match');
    expect(api.put).not.toHaveBeenCalled();
  });
});

describe('SettingsScreen: appearance', () => {
  it('toggles dark mode and persists it', async () => {
    renderSettings();
    fireEvent.press(screen.getByText('Appearance'));

    const toggle = screen.getByRole('switch');
    expect(toggle.props.value).toBe(false);
    fireEvent(toggle, 'valueChange', true);

    await waitFor(() => expect(useThemeStore.getState().isDark).toBe(true));
    expect(await AsyncStorage.getItem('@church_connect_dark_mode')).toBe('true');
    expect(screen.getByRole('switch').props.value).toBe(true);
  });

  it('shows the church branding colours, read-only for members', () => {
    renderSettings('MEMBER');
    fireEvent.press(screen.getByText('Appearance'));
    expect(screen.getByText('#FF0000')).toBeTruthy();
    expect(screen.getByText('#00FF00')).toBeTruthy();
    expect(screen.getByText('Colors are set by your church administrator.')).toBeTruthy();
    expect(screen.queryByText('Edit Church Branding')).toBeNull();
  });

  it('lets admins jump to Church Settings from branding', () => {
    renderSettings('CHURCH_ADMIN');
    fireEvent.press(screen.getByText('Appearance'));
    fireEvent.press(screen.getByText('Edit Church Branding'));
    expect(navigation.navigate).toHaveBeenCalledWith('ChurchSettings');
  });
});

describe('SettingsScreen: sign out', () => {
  it('asks for confirmation and logs out on confirm', async () => {
    renderSettings();
    api.post.mockResolvedValue(ok(null));
    fireEvent.press(screen.getByText('Sign Out'));

    expect(alertSpy).toHaveBeenCalledWith('Sign Out', 'Are you sure you want to sign out?', expect.any(Array));
    const buttons = alertSpy.mock.calls[0][2];
    await act(async () => {
      await buttons[1].onPress();
    });

    expect(api.post).toHaveBeenCalledWith('/auth/logout');
    expect(useAuthStore.getState().token).toBeNull();
  });
});
