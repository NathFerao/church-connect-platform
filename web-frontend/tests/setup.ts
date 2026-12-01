import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { resetNavigation } from './mocks/next-navigation';
import { resetStores } from './utils/auth';
import { apiMock } from './mocks/api';

// ── Global module mocks ──────────────────────────────────────────────────────
vi.mock('next/navigation', () => import('./mocks/next-navigation'));
vi.mock('react-hot-toast', () => import('./mocks/toast'));
// next/link renders a plain <a> so tests do not depend on Next's router context.
vi.mock('next/link', () => import('./mocks/next-link'));

// ── jsdom gaps used by shadcn/radix components ───────────────────────────────
if (!window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

if (!('ResizeObserver' in window)) {
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  Object.defineProperty(window, 'ResizeObserver', { writable: true, value: ResizeObserverStub });
  Object.defineProperty(globalThis, 'ResizeObserver', { writable: true, value: ResizeObserverStub });
}

window.scrollTo = (() => {}) as typeof window.scrollTo;

// ── Per-test reset ───────────────────────────────────────────────────────────
afterEach(() => {
  cleanup();
  resetNavigation();
  Object.values(apiMock).forEach((fn) => fn.mockReset());
  resetStores();
  sessionStorage.clear();
  localStorage.clear();
  document.documentElement.className = '';
  window.history.replaceState({}, '', '/');
});
