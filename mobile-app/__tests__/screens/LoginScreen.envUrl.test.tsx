// LoginScreen reads EXPO_PUBLIC_API_URL when the module loads, so it is set
// before the screen is required (imports would be hoisted above this line).
process.env.EXPO_PUBLIC_API_URL = 'https://custom-api.example.com/api/v1';

import React from 'react';
import * as WebBrowser from 'expo-web-browser';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { makeNavigation, renderWithProviders } from '../helpers/render';

jest.mock('../../src/services/api', () => require('../helpers/apiMock'));

// eslint-disable-next-line @typescript-eslint/no-var-requires
const LoginScreen = require('../../src/screens/LoginScreen').default;

afterAll(() => {
  delete process.env.EXPO_PUBLIC_API_URL;
});

it('uses EXPO_PUBLIC_API_URL for the Google sign-in URL when it is set', async () => {
  (WebBrowser.openAuthSessionAsync as jest.Mock).mockResolvedValue({ type: 'cancel' });
  renderWithProviders(<LoginScreen navigation={makeNavigation()} route={{ key: 'Login', name: 'Login' }} />);

  fireEvent.press(screen.getByText('Continue with Google'));

  await waitFor(() =>
    expect(WebBrowser.openAuthSessionAsync).toHaveBeenCalledWith(
      'https://custom-api.example.com/api/v1/auth/google?source=mobile&redirect_uri=' +
        encodeURIComponent('churchconnect://auth/callback'),
      'churchconnect://auth/callback',
      expect.any(Object)
    )
  );
});
