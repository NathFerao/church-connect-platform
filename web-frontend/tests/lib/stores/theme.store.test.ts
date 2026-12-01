import { describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/lib/stores/auth.store';
import { useThemeStore } from '@/lib/stores/theme.store';
import { church, makeUser } from '../../utils/auth';

describe('theme store', () => {
  it('uses the default brand when nobody is logged in (fresh module)', async () => {
    vi.resetModules();
    const { useThemeStore: fresh } = await import('@/lib/stores/theme.store');
    const s = fresh.getState();
    expect(s.primary).toBe('#4F46E5');
    expect(s.secondary).toBe('#10B981');
    expect(s.logoUrl).toBeNull();
    expect(s.churchName).toBe('Church Connect');
    expect(s.isDark).toBe(false);
  });

  it('initialises from the church already in the auth store (fresh module)', async () => {
    vi.resetModules();
    const auth = await import('@/lib/stores/auth.store');
    auth.useAuthStore.getState().setAuth(makeUser(), 'tok', church);
    const { useThemeStore: fresh } = await import('@/lib/stores/theme.store');

    const s = fresh.getState();
    expect(s.primary).toBe(church.primaryColor);
    expect(s.secondary).toBe(church.secondaryColor);
    expect(s.logoUrl).toBe(church.logoUrl);
    expect(s.churchName).toBe(church.name);
  });

  it('refresh() pulls colours, logo and name from the auth store church', () => {
    useAuthStore.getState().setAuth(makeUser(), 'tok', church);
    useThemeStore.getState().refresh();

    const s = useThemeStore.getState();
    expect(s.primary).toBe('#112233');
    expect(s.secondary).toBe('#445566');
    expect(s.logoUrl).toBe('/uploads/logo.png');
    expect(s.churchName).toBe('Grace Community Church');
  });

  it('refresh() falls back to defaults after logout', () => {
    useAuthStore.getState().setAuth(makeUser(), 'tok', church);
    useThemeStore.getState().refresh();
    useAuthStore.getState().logout();
    useThemeStore.getState().refresh();

    const s = useThemeStore.getState();
    expect(s.primary).toBe('#4F46E5');
    expect(s.secondary).toBe('#10B981');
    expect(s.logoUrl).toBeNull();
    expect(s.churchName).toBe('Church Connect');
  });

  it('refresh() falls back per-field when the church has empty values', () => {
    useAuthStore
      .getState()
      .setAuth(makeUser(), 'tok', { ...church, primaryColor: '', secondaryColor: '', logoUrl: null });
    useThemeStore.getState().refresh();
    expect(useThemeStore.getState().primary).toBe('#4F46E5');
    expect(useThemeStore.getState().secondary).toBe('#10B981');
    expect(useThemeStore.getState().logoUrl).toBeNull();
  });

  it('refresh() does not change dark mode', () => {
    useThemeStore.setState({ isDark: true });
    useThemeStore.getState().refresh();
    expect(useThemeStore.getState().isDark).toBe(true);
  });

  it('toggleDark flips isDark and the "dark" class on <html>', () => {
    const html = document.documentElement;
    useThemeStore.getState().toggleDark();
    expect(useThemeStore.getState().isDark).toBe(true);
    expect(html.classList.contains('dark')).toBe(true);

    useThemeStore.getState().toggleDark();
    expect(useThemeStore.getState().isDark).toBe(false);
    expect(html.classList.contains('dark')).toBe(false);
  });

  it('persists only isDark to localStorage under "cc-theme"', () => {
    useAuthStore.getState().setAuth(makeUser(), 'tok', church);
    useThemeStore.getState().refresh();
    useThemeStore.getState().toggleDark();

    const stored = JSON.parse(localStorage.getItem('cc-theme') ?? 'null');
    expect(stored.state).toEqual({ isDark: true });
  });

  it('rehydrates isDark from localStorage', async () => {
    localStorage.setItem('cc-theme', JSON.stringify({ state: { isDark: true }, version: 0 }));
    await useThemeStore.persist.rehydrate();
    expect(useThemeStore.getState().isDark).toBe(true);
  });
});
