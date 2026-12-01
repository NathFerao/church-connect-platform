import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import ResetPasswordScreen from '../../src/screens/ResetPasswordScreen';
import apiModule from '../../src/services/api';
import type { MockApi } from '../helpers/apiMock';
import { getInputByLabel, makeNavigation, renderWithProviders } from '../helpers/render';
import { apiError, ok } from '../helpers/fixtures';

jest.mock('../../src/services/api', () => require('../helpers/apiMock'));
const api = apiModule as unknown as MockApi;

let alertSpy: jest.SpyInstance;
let navigation: ReturnType<typeof makeNavigation>;

function renderScreen() {
  navigation = makeNavigation();
  return renderWithProviders(
    <ResetPasswordScreen
      navigation={navigation}
      route={{ key: 'ResetPassword', name: 'ResetPassword', params: { token: 'reset-tok' } } as any}
    />
  );
}

function renderWithParams(params: unknown) {
  navigation = makeNavigation();
  return renderWithProviders(
    <ResetPasswordScreen
      navigation={navigation}
      route={{ key: 'ResetPassword', name: 'ResetPassword', params } as any}
    />
  );
}

function fill(newPassword: string, confirm: string) {
  fireEvent.changeText(getInputByLabel('New Password'), newPassword);
  fireEvent.changeText(getInputByLabel('Confirm New Password'), confirm);
  fireEvent.press(screen.getByText('Set New Password'));
}

beforeEach(() => {
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

describe('ResetPasswordScreen', () => {
  it('posts the route token and new password, then offers to go to Login', async () => {
    api.post.mockResolvedValue(ok(null));
    renderScreen();
    fill('newpassword1', 'newpassword1');

    await waitFor(() => expect(alertSpy).toHaveBeenCalled());
    expect(api.post).toHaveBeenCalledWith('/auth/reset-password', { token: 'reset-tok', newPassword: 'newpassword1' });

    const [title, , buttons] = alertSpy.mock.calls[0];
    expect(title).toBe('Password Reset');
    buttons[0].onPress();
    expect(navigation.navigate).toHaveBeenCalledWith('Login');
  });

  it('validates length and matching before calling the API', () => {
    renderScreen();
    fill('short', 'short');
    expect(alertSpy).toHaveBeenLastCalledWith('Error', 'Password must be at least 8 characters');
    fill('longenough1', 'longenough2');
    expect(alertSpy).toHaveBeenLastCalledWith('Error', 'Passwords do not match');
    expect(api.post).not.toHaveBeenCalled();
  });

  it('shows the server error for an expired link', async () => {
    api.post.mockRejectedValue(apiError(400, 'Invalid or expired reset token'));
    renderScreen();
    fill('newpassword1', 'newpassword1');
    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith('Reset Failed', 'Invalid or expired reset token')
    );
  });

  it('reads the token from route params (as a deep link delivers it)', async () => {
    api.post.mockResolvedValue(ok(null));
    renderWithParams({ token: 'from-link-0123abcd' });
    fill('newpassword1', 'newpassword1');
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/auth/reset-password', {
        token: 'from-link-0123abcd', newPassword: 'newpassword1',
      })
    );
  });

  it.each([
    ['no params', undefined],
    ['no token', {}],
    ['an empty token', { token: '' }],
    ['a blank token', { token: '   ' }],
  ])('shows a clear error and no form for a link with %s', (_label, params) => {
    renderWithParams(params);

    expect(screen.getByText('Invalid Reset Link')).toBeTruthy();
    expect(screen.getByText(/missing its token/i)).toBeTruthy();
    expect(screen.queryByText('Set New Password')).toBeNull();
    expect(api.post).not.toHaveBeenCalled();

    fireEvent.press(screen.getByText('Request a New Link'));
    expect(navigation.navigate).toHaveBeenCalledWith('ForgotPassword');
    fireEvent.press(screen.getByText('Back to Sign In'));
    expect(navigation.navigate).toHaveBeenCalledWith('Login');
  });
});
