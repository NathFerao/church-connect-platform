/* eslint-env jest */
// Global mocks for the jest-expo test environment. Nothing here talks to a
// real device, keychain or network.

// ── expo-secure-store: in-memory keychain ────────────────────────────────────
jest.mock('expo-secure-store', () => {
  const store = new Map();
  return {
    __store: store,
    getItemAsync: jest.fn(async (key) => (store.has(key) ? store.get(key) : null)),
    setItemAsync: jest.fn(async (key, value) => {
      store.set(key, value);
    }),
    deleteItemAsync: jest.fn(async (key) => {
      store.delete(key);
    }),
  };
});

// ── AsyncStorage: the package's official jest mock ───────────────────────────
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

// ── expo-web-browser ─────────────────────────────────────────────────────────
jest.mock('expo-web-browser', () => ({
  maybeCompleteAuthSession: jest.fn(() => ({ type: 'failed' })),
  openAuthSessionAsync: jest.fn(async () => ({ type: 'cancel' })),
  openBrowserAsync: jest.fn(async () => ({ type: 'opened' })),
}));

// ── expo-linking: deterministic app scheme ───────────────────────────────────
jest.mock('expo-linking', () => ({
  createURL: jest.fn((path) => `churchconnect://${path}`),
  addEventListener: jest.fn(() => ({ remove: jest.fn() })),
  getInitialURL: jest.fn(async () => null),
  openURL: jest.fn(async () => true),
}));

// ── Safe area: official mock gives fixed insets/frame ────────────────────────
jest.mock('react-native-safe-area-context', () =>
  require('react-native-safe-area-context/jest/mock').default
);

// ── Icons: react-native-paper looks for @expo/vector-icons (nested inside
// expo/node_modules, so not resolvable from here) and jest-expo maps
// react-native-vector-icons onto it. Provide a virtual stand-in that renders
// the icon name as text, so tests can find icons such as "heart-outline".
jest.mock(
  '@expo/vector-icons/MaterialCommunityIcons',
  () => {
    const React = require('react');
    const { Text } = require('react-native');
    const Icon = ({ name, testID }) => React.createElement(Text, { testID }, name);
    return { __esModule: true, default: Icon };
  },
  { virtual: true }
);

// ── Native date picker: render a placeholder only ────────────────────────────
jest.mock('@react-native-community/datetimepicker', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: (props) => React.createElement(View, { testID: `datetimepicker-${props.mode}` }),
  };
});

// ── Known noise ──────────────────────────────────────────────────────────────
// EventsScreen gives its Card `overflow: 'hidden'`, which makes Paper's Surface
// log a dev-only shadow warning on every render. Drop just that message.
const originalWarn = console.warn;
console.warn = (...args) => {
  if (typeof args[0] === 'string' && args[0].includes('When setting overflow to hidden on Surface')) return;
  originalWarn(...args);
};
