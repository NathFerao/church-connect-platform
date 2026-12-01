import { config } from '../config/constants';

export const DEFAULT_MOBILE_REDIRECT = 'churchconnect://auth/callback';

// The JWT is appended to the mobile redirect URL, so only app-owned URL
// schemes are allowed. Anything else (https://evil.example, javascript:, etc.)
// is rejected.
export const isAllowedMobileRedirect = (uri: string): boolean => {
  try {
    const url = new URL(uri);
    const scheme = url.protocol.replace(/:$/, '').toLowerCase();
    return config.mobileRedirectSchemes.includes(scheme) && !url.username && !url.password;
  } catch {
    return false;
  }
};

// Final mobile redirect target: the requested URI if allowed, else the default.
export const resolveMobileRedirect = (redirectUri?: string): string =>
  redirectUri && isAllowedMobileRedirect(redirectUri) ? redirectUri : DEFAULT_MOBILE_REDIRECT;

export const appendToken = (url: string, token: string): string =>
  `${url}${url.includes('?') ? '&' : '?'}token=${token}`;
