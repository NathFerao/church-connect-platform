import React from 'react';
import { render, RenderOptions, screen } from '@testing-library/react-native';
import { PaperProvider } from 'react-native-paper';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useAuthStore, User, Church } from '../../src/stores/auth.store';
import { useThemeStore } from '../../src/stores/theme.store';

/** Renders a screen inside the providers App.tsx gives it (Paper + safe area). */
export function renderWithProviders(ui: React.ReactElement, options?: RenderOptions) {
  return render(
    <SafeAreaProvider>
      <PaperProvider>{ui}</PaperProvider>
    </SafeAreaProvider>,
    options
  );
}

/** Puts the auth store straight into a logged-in state without touching SecureStore. */
export function setLoggedIn(user: User | null, church: Church | null = null, token = 'test-token') {
  useAuthStore.setState({ user, church, token: user ? token : null, isLoading: false });
}

export function resetStores() {
  useAuthStore.setState({ user: null, church: null, token: null, isLoading: true });
  useThemeStore.setState({ isDark: false, isLoaded: false });
}

/** A navigation prop stub for screens rendered outside a navigator. */
export function makeNavigation() {
  return { navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn() } as any;
}

/**
 * Finds a react-native-paper TextInput by its floating label. Paper renders the
 * label as a sibling Text with no accessibilityLabel on the input, so walk up
 * from the label to the nearest ancestor that holds exactly one native input.
 */
export function getInputByLabel(label: string) {
  const isInput = (n: { type: unknown; props: Record<string, unknown> }) =>
    typeof n.type === 'string' && n.type === 'TextInput';
  const labels = screen.getAllByText(label, { exact: true, includeHiddenElements: true });
  for (const start of labels) {
    let node = start.parent;
    while (node) {
      const inputs = node.findAll(isInput);
      if (inputs.length === 1) return inputs[0];
      if (inputs.length > 1) break;
      node = node.parent;
    }
  }
  throw new Error(`No TextInput labelled "${label}"`);
}
