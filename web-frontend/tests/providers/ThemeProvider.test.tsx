import { describe, expect, it } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import ThemeProvider from '@/providers/ThemeProvider';
import { useAuthStore } from '@/lib/stores/auth.store';
import { useThemeStore } from '@/lib/stores/theme.store';
import { church, makeUser } from '../utils/auth';

const cssVar = (name: string) => document.documentElement.style.getPropertyValue(name);

describe('ThemeProvider', () => {
  it('renders children and applies the default brand colours as CSS variables', () => {
    render(
      <ThemeProvider>
        <p>child</p>
      </ThemeProvider>
    );
    expect(screen.getByText('child')).toBeInTheDocument();
    expect(cssVar('--cc-primary')).toBe('#4F46E5');
    expect(cssVar('--cc-secondary')).toBe('#10B981');
  });

  it('re-applies the church colours when the church in the auth store changes', () => {
    render(<ThemeProvider>x</ThemeProvider>);
    act(() => {
      useAuthStore.getState().setAuth(makeUser(), 'tok', church);
    });
    expect(useThemeStore.getState().primary).toBe(church.primaryColor);
    expect(cssVar('--cc-primary')).toBe(church.primaryColor);
    expect(cssVar('--cc-secondary')).toBe(church.secondaryColor);
  });

  it('syncs the "dark" class on <html> with isDark', () => {
    useThemeStore.setState({ isDark: true });
    render(<ThemeProvider>x</ThemeProvider>);
    expect(document.documentElement).toHaveClass('dark');
    act(() => useThemeStore.setState({ isDark: false }));
    expect(document.documentElement).not.toHaveClass('dark');
  });
});
