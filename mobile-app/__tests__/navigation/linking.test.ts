import { getStateFromPath } from '@react-navigation/native';
import {
  linking, linkingConfig, LINKING_PREFIXES, isOAuthCallbackUrl, shouldHandleUrl,
} from '../../src/navigation/linking';
import { useAuthStore } from '../../src/stores/auth.store';

jest.mock('../../src/services/api', () => require('../helpers/apiMock'));

/** The deepest route in a navigation state. */
function leaf(state: any): any {
  let route = state?.routes?.[state.index ?? state.routes.length - 1];
  while (route?.state) route = route.state.routes[route.state.index ?? route.state.routes.length - 1];
  return route;
}

describe('linking config', () => {
  it('uses the app scheme and the web origin as prefixes', () => {
    expect(LINKING_PREFIXES).toEqual(['churchconnect://', 'https://church-connect-platform.vercel.app']);
    expect(linking.prefixes).toBe(LINKING_PREFIXES);
  });

  it('maps reset-password?token=abc to Auth > ResetPassword with the token', () => {
    const state = getStateFromPath('reset-password?token=abc', linkingConfig as any) as any;
    expect(state.routes[0].name).toBe('Auth');
    expect(leaf(state)).toMatchObject({ name: 'ResetPassword', params: { token: 'abc' } });
    // Login sits underneath, so going back from the reset screen lands on sign-in.
    expect(state.routes[0].state.routes.map((r: any) => r.name)).toEqual(['Login', 'ResetPassword']);
  });

  it('maps a reset link without a token to ResetPassword with no token', () => {
    const state = getStateFromPath('reset-password', linkingConfig as any) as any;
    expect(leaf(state).name).toBe('ResetPassword');
    expect(leaf(state).params?.token).toBeUndefined();
  });

  it('does not map auth/callback (the Google OAuth redirect)', () => {
    expect(getStateFromPath('auth/callback?token=jwt', linkingConfig as any)).toBeUndefined();
  });
});

describe('linking filter', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: null, user: null, church: null, isLoading: false });
  });

  it.each([
    'churchconnect://auth/callback?token=jwt',
    'churchconnect:///auth/callback?token=jwt',
    'exp://192.168.0.35:8081/--/auth/callback?token=jwt',
  ])('never handles the OAuth callback %s', (url) => {
    expect(isOAuthCallbackUrl(url)).toBe(true);
    expect(linking.filter!(url)).toBe(false);
  });

  it('handles reset links while signed out', () => {
    expect(linking.filter!('https://church-connect-platform.vercel.app/reset-password?token=abc')).toBe(true);
    expect(linking.filter!('churchconnect://reset-password?token=abc')).toBe(true);
  });

  it('ignores reset links while signed in', () => {
    useAuthStore.setState({ token: 'tok' });
    expect(linking.filter!('https://church-connect-platform.vercel.app/reset-password?token=abc')).toBe(false);
    expect(shouldHandleUrl('churchconnect://reset-password?token=abc', true)).toBe(false);
  });

  it('does not mistake look-alike paths for the OAuth callback or reset link', () => {
    expect(isOAuthCallbackUrl('churchconnect://auth/callbacks')).toBe(false);
    expect(shouldHandleUrl('churchconnect://reset-passwords', true)).toBe(true);
  });
});
