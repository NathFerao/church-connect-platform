import type { LinkingOptions, NavigatorScreenParams } from '@react-navigation/native';
import type { AuthStackParamList } from './AppNavigator';
import { useAuthStore } from '../stores/auth.store';

/** The web app that sends password-reset emails; Android App Links open its /reset-password URLs here. */
export const WEB_ORIGIN = 'https://church-connect-platform.vercel.app';

export const LINKING_PREFIXES = ['churchconnect://', WEB_ORIGIN];

/**
 * The Google OAuth callback (churchconnect://auth/callback?token=...) is handled by
 * LoginScreen/RegisterScreen through WebBrowser.openAuthSessionAsync and an expo-linking
 * listener. React Navigation must never try to route it.
 */
export function isOAuthCallbackUrl(url: string): boolean {
  return /(^|[/:])auth\/callback(?=[/?#]|$)/.test(url);
}

export function isResetPasswordUrl(url: string): boolean {
  return /(^|[/:])reset-password(?=[/?#]|$)/.test(url);
}

/**
 * Decides whether React Navigation handles an incoming URL at all.
 * - OAuth callbacks are left to the auth screens.
 * - Reset links are ignored while signed in: the Auth stack (which holds ResetPassword) is not
 *   mounted then, and resetting someone's password under an active session is not something we
 *   want to do silently. The user can sign out and open the link again.
 */
export function shouldHandleUrl(url: string, isSignedIn: boolean = !!useAuthStore.getState().token): boolean {
  if (isOAuthCallbackUrl(url)) return false;
  if (isResetPasswordUrl(url) && isSignedIn) return false;
  return true;
}

export type RootStackParamList = {
  Auth: NavigatorScreenParams<AuthStackParamList> | undefined;
  UnassignedRoot: undefined;
  MainRoot: undefined;
};

export const linkingConfig: NonNullable<LinkingOptions<RootStackParamList>['config']> = {
  screens: {
    Auth: {
      // Keep Login under ResetPassword so "back" from a deep link lands on Login.
      initialRouteName: 'Login',
      screens: {
        // reset-password?token=<hex> -> params { token }
        ResetPassword: 'reset-password',
      },
    },
  },
};

export const linking: LinkingOptions<RootStackParamList> = {
  prefixes: LINKING_PREFIXES,
  filter: (url) => shouldHandleUrl(url),
  config: linkingConfig,
};
