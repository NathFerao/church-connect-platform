import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import ForgotPasswordScreen from '../../src/screens/ForgotPasswordScreen';
import apiModule from '../../src/services/api';
import type { MockApi } from '../helpers/apiMock';
import { getInputByLabel, makeNavigation, renderWithProviders } from '../helpers/render';
import { apiError, ok } from '../helpers/fixtures';

jest.mock('../../src/services/api', () => require('../helpers/apiMock'));
const api = apiModule as unknown as MockApi;

let navigation: ReturnType<typeof makeNavigation>;

function renderScreen() {
  navigation = makeNavigation();
  return renderWithProviders(
    <ForgotPasswordScreen navigation={navigation} route={{ key: 'ForgotPassword', name: 'ForgotPassword' } as any} />
  );
}

describe('ForgotPasswordScreen', () => {
  it('posts the lower-cased email and shows the confirmation', async () => {
    api.post.mockResolvedValue(ok(null));
    renderScreen();

    fireEvent.changeText(getInputByLabel('Email'), ' Jane@Example.com ');
    fireEvent.press(screen.getByText('Send Reset Link'));

    expect(await screen.findByText('Check Your Email')).toBeTruthy();
    expect(api.post).toHaveBeenCalledWith('/auth/forgot-password', { email: 'jane@example.com' });
  });

  it('shows the same confirmation when the API fails (does not reveal whether the email exists)', async () => {
    api.post.mockRejectedValue(apiError(404, 'User not found'));
    renderScreen();

    fireEvent.changeText(getInputByLabel('Email'), 'nobody@example.com');
    fireEvent.press(screen.getByText('Send Reset Link'));

    expect(await screen.findByText('Check Your Email')).toBeTruthy();
  });

  it('does not submit an empty email', () => {
    renderScreen();
    fireEvent.press(screen.getByText('Send Reset Link'));
    expect(api.post).not.toHaveBeenCalled();
    expect(screen.queryByText('Check Your Email')).toBeNull();
  });

  it('goes back to Login', () => {
    renderScreen();
    fireEvent.press(screen.getByText('Back to Sign In'));
    expect(navigation.navigate).toHaveBeenCalledWith('Login');
  });
});
