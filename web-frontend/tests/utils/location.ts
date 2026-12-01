import { vi } from 'vitest';

/**
 * jsdom does not implement navigation, so `window.location.href = ...` is a
 * no-op there. This swaps `location` for a plain object so tests can read the
 * URL a component tried to navigate to. Call `vi.unstubAllGlobals()` after.
 */
export function captureLocationAssign() {
  const fake = { href: 'http://localhost:3000/', search: '', pathname: '/', assign: vi.fn(), replace: vi.fn() };
  vi.stubGlobal('location', fake);
  return fake;
}
