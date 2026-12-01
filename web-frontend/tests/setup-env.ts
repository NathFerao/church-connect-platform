/**
 * Runs before tests/setup.ts (and before any store module is imported).
 *
 * Newer Node versions ship their own global `localStorage`, which is undefined
 * unless Node is started with --localstorage-file. It shadows jsdom's, so the
 * theme store's persist middleware would get no storage. Point the global back
 * at jsdom's implementation.
 */
const jsdomWindow = (globalThis as unknown as { jsdom?: { window: Window } }).jsdom?.window;

for (const key of ['localStorage', 'sessionStorage'] as const) {
  let current: Storage | undefined;
  try {
    current = globalThis[key];
  } catch {
    current = undefined;
  }
  if (!current && jsdomWindow) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      enumerable: true,
      get: () => jsdomWindow[key],
    });
  }
}

export {};
