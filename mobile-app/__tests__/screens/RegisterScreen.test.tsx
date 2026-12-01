import React from 'react';
import { Alert } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import RegisterScreen from '../../src/screens/RegisterScreen';
import { useAuthStore } from '../../src/stores/auth.store';
import apiModule from '../../src/services/api';
import type { MockApi } from '../helpers/apiMock';
import { getInputByLabel, makeNavigation, renderWithProviders, resetStores } from '../helpers/render';
import { apiError, makeUser, ok } from '../helpers/fixtures';

jest.mock('../../src/services/api', () => require('../helpers/apiMock'));
const api = apiModule as unknown as MockApi;
const store = (SecureStore as any).__store as Map<string, string>;

let alertSpy: jest.SpyInstance;
let navigation: ReturnType<typeof makeNavigation>;

function renderRegister() {
  navigation = makeNavigation();
  return renderWithProviders(
    <RegisterScreen navigation={navigation} route={{ key: 'Register', name: 'Register' } as any} />
  );
}

function fillForm(values: Partial<Record<'first' | 'last' | 'email' | 'password' | 'confirm', string>> = {}) {
  const v = { first: ' Jane ', last: ' Doe ', email: ' Jane@Example.com ', password: 'password1', confirm: 'password1', ...values };
  fireEvent.changeText(getInputByLabel('First Name'), v.first);
  fireEvent.changeText(getInputByLabel('Last Name'), v.last);
  fireEvent.changeText(getInputByLabel('Email'), v.email);
  fireEvent.changeText(getInputByLabel('Password'), v.password);
  fireEvent.changeText(getInputByLabel('Confirm Password'), v.confirm);
}

beforeEach(() => {
  store.clear();
  resetStores();
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

describe('RegisterScreen', () => {
  it('posts the trimmed form to /auth/register and stores the new (unassigned) session', async () => {
    api.post.mockResolvedValue(ok({ user: makeUser({ churchId: null }), token: 'new-jwt' }));
    renderRegister();

    fillForm();
    fireEvent.press(screen.getAllByText('Create Account').at(-1)!);

    await waitFor(() => expect(useAuthStore.getState().token).toBe('new-jwt'));
    expect(api.post).toHaveBeenCalledWith('/auth/register', {
      firstName: 'Jane', lastName: 'Doe', email: 'jane@example.com', password: 'password1',
    });
    expect(useAuthStore.getState().church).toBeNull();
  });

  it('requires every field', () => {
    renderRegister();
    fillForm({ last: '' });
    fireEvent.press(screen.getAllByText('Create Account').at(-1)!);
    expect(alertSpy).toHaveBeenCalledWith('Error', 'Please fill in all fields');
    expect(api.post).not.toHaveBeenCalled();
  });

  it('requires a password of at least 8 characters', () => {
    renderRegister();
    fillForm({ password: 'short', confirm: 'short' });
    fireEvent.press(screen.getAllByText('Create Account').at(-1)!);
    expect(alertSpy).toHaveBeenCalledWith('Error', 'Password must be at least 8 characters');
    expect(api.post).not.toHaveBeenCalled();
  });

  it('requires matching passwords', () => {
    renderRegister();
    fillForm({ confirm: 'password2' });
    fireEvent.press(screen.getAllByText('Create Account').at(-1)!);
    expect(alertSpy).toHaveBeenCalledWith('Error', 'Passwords do not match');
    expect(api.post).not.toHaveBeenCalled();
  });

  it('shows the server error when registration fails', async () => {
    api.post.mockRejectedValue(apiError(409, 'Email already registered'));
    renderRegister();
    fillForm();
    fireEvent.press(screen.getAllByText('Create Account').at(-1)!);

    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith('Registration Failed', 'Email already registered')
    );
    expect(useAuthStore.getState().token).toBeNull();
  });

  it('opens the same Google auth session as the login screen', async () => {
    (WebBrowser.openAuthSessionAsync as jest.Mock).mockResolvedValue({ type: 'cancel' });
    renderRegister();
    fireEvent.press(screen.getByText('Continue with Google'));

    await waitFor(() =>
      expect(WebBrowser.openAuthSessionAsync).toHaveBeenCalledWith(
        'https://church-connect-api-qylf.onrender.com/api/v1/auth/google?source=mobile&redirect_uri=' +
          encodeURIComponent('churchconnect://auth/callback'),
        'churchconnect://auth/callback',
        { createTask: false, showInRecents: false }
      )
    );
  });

  it('links back to Login', () => {
    jest.useFakeTimers();
    try {
      renderRegister();
      fireEvent.press(screen.getByText('Sign in'));
      act(() => jest.runAllTimers());
      expect(navigation.navigate).toHaveBeenCalledWith('Login');
    } finally {
      jest.useRealTimers();
    }
  });

  describe('[#21] cancelling Google sign-in re-enables the buttons', () => {
    it.each(['cancel', 'dismiss'])('[#21] after "%s" the Google and email buttons work again', async (type) => {
      (WebBrowser.openAuthSessionAsync as jest.Mock).mockResolvedValue({ type });
      api.post.mockResolvedValue(ok({ user: makeUser(), token: 'jwt' }));
      renderRegister();

      fireEvent.press(screen.getByText('Continue with Google'));
      await waitFor(() => expect(WebBrowser.openAuthSessionAsync).toHaveBeenCalledTimes(1));

      // A disabled touchable ignores presses, so a second call proves the Google button is enabled.
      await waitFor(() => {
        fireEvent.press(screen.getByText('Continue with Google'));
        expect(WebBrowser.openAuthSessionAsync).toHaveBeenCalledTimes(2);
      });

      // ...and the email/password button is enabled too.
      fillForm();
      fireEvent.press(screen.getAllByText('Create Account').at(-1)!);
      await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    });
  });
});
