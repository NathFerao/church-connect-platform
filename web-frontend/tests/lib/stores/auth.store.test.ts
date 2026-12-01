import { describe, expect, it } from 'vitest';
import { getState, useAuthStore } from '@/lib/stores/auth.store';
import { useAuthStore as fromIndex, useThemeStore as themeFromIndex } from '@/lib/stores';
import { useThemeStore } from '@/lib/stores/theme.store';
import { church, makeUser } from '../../utils/auth';

const readPersisted = () => JSON.parse(sessionStorage.getItem('cc-auth') ?? 'null');

describe('auth store', () => {
  it('starts logged out', () => {
    const s = useAuthStore.getState();
    expect(s.user).toBeNull();
    expect(s.token).toBeNull();
    expect(s.church).toBeNull();
    expect(s.isLoading).toBe(false);
  });

  it('setAuth stores user, token and church and clears isLoading', () => {
    const user = makeUser({ role: 'PASTOR' });
    useAuthStore.getState().setLoading(true);
    useAuthStore.getState().setAuth(user, 'tok', church);

    const s = useAuthStore.getState();
    expect(s.user).toEqual(user);
    expect(s.token).toBe('tok');
    expect(s.church).toEqual(church);
    expect(s.isLoading).toBe(false);
  });

  it('logout clears user, token and church', () => {
    useAuthStore.getState().setAuth(makeUser(), 'tok', church);
    useAuthStore.getState().logout();

    const s = useAuthStore.getState();
    expect(s.user).toBeNull();
    expect(s.token).toBeNull();
    expect(s.church).toBeNull();
  });

  it('setLoading toggles isLoading', () => {
    useAuthStore.getState().setLoading(true);
    expect(useAuthStore.getState().isLoading).toBe(true);
    useAuthStore.getState().setLoading(false);
    expect(useAuthStore.getState().isLoading).toBe(false);
  });

  it('persists to sessionStorage under "cc-auth" (not localStorage)', () => {
    const user = makeUser();
    useAuthStore.getState().setAuth(user, 'persisted-token', church);

    const stored = readPersisted();
    expect(stored.state).toMatchObject({ user, token: 'persisted-token', church });
    expect(localStorage.getItem('cc-auth')).toBeNull();
  });

  it('logout overwrites the persisted session', () => {
    useAuthStore.getState().setAuth(makeUser(), 'tok', church);
    useAuthStore.getState().logout();
    expect(readPersisted().state).toMatchObject({ user: null, token: null, church: null });
  });

  it('rehydrates a session from sessionStorage', async () => {
    const user = makeUser({ firstName: 'Restored' });
    sessionStorage.setItem(
      'cc-auth',
      JSON.stringify({ state: { user, token: 'from-storage', church, isLoading: false }, version: 0 })
    );

    await useAuthStore.persist.rehydrate();

    expect(useAuthStore.getState().token).toBe('from-storage');
    expect(useAuthStore.getState().user?.firstName).toBe('Restored');
    expect(useAuthStore.getState().church).toEqual(church);
  });

  it('exports getState bound to the same store (used by lib/api)', () => {
    useAuthStore.getState().setAuth(makeUser(), 'same', church);
    expect(getState().token).toBe('same');
  });

  it('re-exports the same stores from lib/stores/index', () => {
    expect(fromIndex).toBe(useAuthStore);
    expect(themeFromIndex).toBe(useThemeStore);
  });
});
