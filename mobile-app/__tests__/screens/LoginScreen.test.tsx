import React from 'react';
import { Alert } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import LoginScreen from '../../src/screens/LoginScreen';
import { useAuthStore } from '../../src/stores/auth.store';
import apiModule from '../../src/services/api';
import type { MockApi } from '../helpers/apiMock';
import { getInputByLabel, makeNavigation, renderWithProviders, resetStores } from '../helpers/render';
import { apiError, makeUser, ok } from '../helpers/fixtures';

jest.mock('../../src/services/api', () => require('../helpers/apiMock'));
const api = apiModule as unknown as MockApi;
const store = (SecureStore as any).__store as Map<string, string>;

const FALLBACK_API = 'https://church-connect-api-qylf.onrender.com/api/v1';
const REDIRECT = 'churchconnect://auth/callback';
// LoginScreen calls createURL when the module loads; clearMocks wipes calls before each test.
const createURLCallsAtImport = [...(Linking.createURL as jest.Mock).mock.calls];

let alertSpy: jest.SpyInstance;
let navigation: ReturnType<typeof makeNavigation>;

function renderLogin() {
  navigation = makeNavigation();
  return renderWithProviders(<LoginScreen navigation={navigation} route={{ key: 'Login', name: 'Login' } as any} />);
}

beforeEach(() => {
  store.clear();
  resetStores();
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

describe('LoginScreen: email and password', () => {
  it('posts trimmed, lower-cased credentials to /auth/login and stores the session', async () => {
    const church = {
      id: 'church-1', name: 'Grace Chapel', logoUrl: null,
      primaryColor: '#AA0000', secondaryColor: '#00AA00',
    };
    api.post.mockResolvedValue(ok({ user: { ...makeUser(), church }, token: 'jwt-1' }));
    renderLogin();

    fireEvent.changeText(getInputByLabel('Email'), '  Jane@Example.COM ');
    fireEvent.changeText(getInputByLabel('Password'), 'secret123');
    fireEvent.press(screen.getByText('Sign In'));

    await waitFor(() => expect(useAuthStore.getState().token).toBe('jwt-1'));
    expect(api.post).toHaveBeenCalledWith('/auth/login', { email: 'jane@example.com', password: 'secret123' });
    expect(useAuthStore.getState().church).toEqual(church);
    expect(store.get('auth_token')).toBe('jwt-1');
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it('fills in default church colours and stores a null church for unassigned users', async () => {
    api.post.mockResolvedValueOnce(
      ok({ user: { ...makeUser(), church: { id: 'c', name: 'No Colours' } }, token: 't' })
    );
    renderLogin();
    fireEvent.changeText(getInputByLabel('Email'), 'a@b.com');
    fireEvent.changeText(getInputByLabel('Password'), 'pw');
    fireEvent.press(screen.getByText('Sign In'));

    await waitFor(() => expect(useAuthStore.getState().token).toBe('t'));
    expect(useAuthStore.getState().church).toMatchObject({
      logoUrl: null, primaryColor: '#4F46E5', secondaryColor: '#7C3AED',
    });
  });

  it('stores a null church when the user has none', async () => {
    api.post.mockResolvedValueOnce(ok({ user: makeUser({ churchId: null }), token: 't2' }));
    renderLogin();
    fireEvent.changeText(getInputByLabel('Email'), 'a@b.com');
    fireEvent.changeText(getInputByLabel('Password'), 'pw');
    fireEvent.press(screen.getByText('Sign In'));

    await waitFor(() => expect(useAuthStore.getState().token).toBe('t2'));
    expect(useAuthStore.getState().church).toBeNull();
  });

  it('shows the server error in an Alert when login fails', async () => {
    api.post.mockRejectedValue(apiError(401, 'Invalid credentials'));
    renderLogin();

    fireEvent.changeText(getInputByLabel('Email'), 'jane@example.com');
    fireEvent.changeText(getInputByLabel('Password'), 'wrong');
    fireEvent.press(screen.getByText('Sign In'));

    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('Login Failed', 'Invalid credentials'));
    expect(useAuthStore.getState().token).toBeNull();
  });

  it('falls back to a generic message when the error has no body', async () => {
    api.post.mockRejectedValue(new Error('Network Error'));
    renderLogin();

    fireEvent.changeText(getInputByLabel('Email'), 'jane@example.com');
    fireEvent.changeText(getInputByLabel('Password'), 'pw');
    fireEvent.press(screen.getByText('Sign In'));

    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith('Login Failed', 'Invalid email or password')
    );
  });

  it('asks for both fields before calling the API', () => {
    renderLogin();
    fireEvent.press(screen.getByText('Sign In'));
    expect(alertSpy).toHaveBeenCalledWith('Error', 'Please fill in all fields');
    expect(api.post).not.toHaveBeenCalled();
  });

  it('navigates to Register and ForgotPassword', () => {
    jest.useFakeTimers();
    try {
      renderLogin();
      fireEvent.press(screen.getByText('Sign up'));
      fireEvent.press(screen.getByText('Forgot password?'));
      act(() => jest.runAllTimers());
      expect(navigation.navigate).toHaveBeenCalledWith('Register');
      expect(navigation.navigate).toHaveBeenCalledWith('ForgotPassword');
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('LoginScreen: Google sign-in', () => {
  const expectedAuthUrl =
    `${FALLBACK_API}/auth/google?source=mobile&redirect_uri=${encodeURIComponent(REDIRECT)}`;

  it('builds the redirect URI with Linking.createURL at import time', () => {
    expect(createURLCallsAtImport).toContainEqual(['auth/callback']);
  });

  it('opens the auth session at /auth/google with source=mobile and the encoded redirect URI', async () => {
    (WebBrowser.openAuthSessionAsync as jest.Mock).mockResolvedValue({ type: 'cancel' });
    renderLogin();

    fireEvent.press(screen.getByText('Continue with Google'));

    await waitFor(() =>
      expect(WebBrowser.openAuthSessionAsync).toHaveBeenCalledWith(expectedAuthUrl, REDIRECT, {
        createTask: false,
        showInRecents: false,
      })
    );
    expect(api.get).not.toHaveBeenCalled();
    expect(useAuthStore.getState().token).toBeNull();
  });

  it('exchanges the returned token via GET /auth/profile and stores the session', async () => {
    (WebBrowser.openAuthSessionAsync as jest.Mock).mockResolvedValue({
      type: 'success',
      url: `${REDIRECT}?token=google%2Ejwt`,
    });
    api.get.mockResolvedValue(
      ok({
        ...makeUser(),
        church: { id: 'church-1', name: 'Grace Chapel', primaryColor: '#123456', secondaryColor: '#654321' },
      })
    );
    renderLogin();

    fireEvent.press(screen.getByText('Continue with Google'));

    await waitFor(() => expect(useAuthStore.getState().token).toBe('google.jwt'));
    expect(api.get).toHaveBeenCalledWith('/auth/profile', {
      headers: { Authorization: 'Bearer google.jwt' },
    });
    expect(useAuthStore.getState().user?.email).toBe('jane@example.com');
    expect(useAuthStore.getState().church).toEqual({
      id: 'church-1', name: 'Grace Chapel', logoUrl: null,
      primaryColor: '#123456', secondaryColor: '#654321',
    });
  });

  it('alerts when the profile exchange fails', async () => {
    (WebBrowser.openAuthSessionAsync as jest.Mock).mockResolvedValue({
      type: 'success',
      url: `${REDIRECT}?token=bad`,
    });
    api.get.mockRejectedValue(apiError(401, 'Unauthorized'));
    renderLogin();

    fireEvent.press(screen.getByText('Continue with Google'));

    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith('Sign-in Failed', 'Could not retrieve your profile. Please try again.')
    );
    expect(useAuthStore.getState().token).toBeNull();
  });

  it('handles a callback deep link that arrives through Linking', async () => {
    api.get.mockResolvedValue(ok(makeUser({ churchId: null })));
    renderLogin();

    const handler = (Linking.addEventListener as jest.Mock).mock.calls.at(-1)[1];
    await act(async () => {
      await handler({ url: `${REDIRECT}?token=deep-link-token` });
    });

    expect(api.get).toHaveBeenCalledWith('/auth/profile', {
      headers: { Authorization: 'Bearer deep-link-token' },
    });
    expect(useAuthStore.getState().token).toBe('deep-link-token');
  });

  describe('[#21] cancelling Google sign-in re-enables the buttons', () => {
    it.each(['cancel', 'dismiss'])('[#21] after "%s" the Google and email buttons work again', async (type) => {
      (WebBrowser.openAuthSessionAsync as jest.Mock).mockResolvedValue({ type });
      api.post.mockResolvedValue(ok({ user: makeUser(), token: 'jwt' }));
      renderLogin();

      fireEvent.press(screen.getByText('Continue with Google'));
      await waitFor(() => expect(WebBrowser.openAuthSessionAsync).toHaveBeenCalledTimes(1));

      // A disabled touchable ignores presses, so a second call proves the Google button is enabled.
      await waitFor(() => {
        fireEvent.press(screen.getByText('Continue with Google'));
        expect(WebBrowser.openAuthSessionAsync).toHaveBeenCalledTimes(2);
      });

      // ...and the email/password button is enabled too.
      fireEvent.changeText(getInputByLabel('Email'), 'jane@example.com');
      fireEvent.changeText(getInputByLabel('Password'), 'secret123');
      fireEvent.press(screen.getByText('Sign In'));
      await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    });
  });
});
