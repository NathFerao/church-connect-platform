import * as SecureStore from 'expo-secure-store';
import { useAuthStore } from '../../src/stores/auth.store';
import apiModule from '../../src/services/api';
import type { MockApi } from '../helpers/apiMock';
import { makeUser, makeChurch, ok } from '../helpers/fixtures';
import { resetStores } from '../helpers/render';

jest.mock('../../src/services/api', () => require('../helpers/apiMock'));
const api = apiModule as unknown as MockApi;
const store = (SecureStore as any).__store as Map<string, string>;

beforeEach(() => {
  store.clear();
  resetStores();
});

describe('auth store', () => {
  it('starts in a loading, logged-out state', () => {
    const s = useAuthStore.getState();
    expect(s.isLoading).toBe(true);
    expect(s.token).toBeNull();
    expect(s.user).toBeNull();
  });

  it('setAuth persists token, user and church to SecureStore and updates state', async () => {
    const user = makeUser();
    const church = makeChurch();
    await useAuthStore.getState().setAuth(user, church, 'tok-1');

    expect(store.get('auth_token')).toBe('tok-1');
    expect(JSON.parse(store.get('auth_user')!)).toEqual(user);
    expect(JSON.parse(store.get('auth_church')!)).toEqual(church);
    expect(useAuthStore.getState()).toMatchObject({ user, church, token: 'tok-1', isLoading: false });
  });

  it('setAuth stores a null church for unassigned users', async () => {
    await useAuthStore.getState().setAuth(makeUser({ churchId: null }), null, 'tok-2');
    expect(store.get('auth_church')).toBe('null');
    expect(useAuthStore.getState().church).toBeNull();
  });

  it('updateUser persists the user and leaves the session alone', async () => {
    await useAuthStore.getState().setAuth(makeUser(), makeChurch(), 'tok');
    await useAuthStore.getState().updateUser(makeUser({ firstName: 'Janet' }));
    expect(JSON.parse(store.get('auth_user')!).firstName).toBe('Janet');
    expect(useAuthStore.getState().user?.firstName).toBe('Janet');
    expect(useAuthStore.getState().token).toBe('tok');
  });

  it('logout calls the API, clears all three keys and resets state', async () => {
    api.post.mockResolvedValue(ok(null));
    await useAuthStore.getState().setAuth(makeUser(), makeChurch(), 'tok');
    await useAuthStore.getState().logout();

    expect(api.post).toHaveBeenCalledWith('/auth/logout');
    expect(store.has('auth_token')).toBe(false);
    expect(store.has('auth_user')).toBe(false);
    expect(store.has('auth_church')).toBe(false);
    expect(useAuthStore.getState()).toMatchObject({ user: null, church: null, token: null, isLoading: false });
  });

  it('logout still clears local state when the API call fails', async () => {
    api.post.mockRejectedValue(new Error('offline'));
    await useAuthStore.getState().setAuth(makeUser(), makeChurch(), 'tok');
    await useAuthStore.getState().logout();

    expect(store.size).toBe(0);
    expect(useAuthStore.getState().token).toBeNull();
  });

  describe('loadToken (hydrate on app start)', () => {
    it('ends loading with no session when there is no token', async () => {
      await useAuthStore.getState().loadToken();
      expect(useAuthStore.getState()).toMatchObject({ token: null, user: null, church: null, isLoading: false });
      expect(api.get).not.toHaveBeenCalled();
    });

    it('restores cached user/church, then refreshes them from /auth/profile', async () => {
      store.set('auth_token', 'tok');
      store.set('auth_user', JSON.stringify(makeUser({ firstName: 'Cached' })));
      store.set('auth_church', JSON.stringify(makeChurch({ name: 'Old Name' })));
      api.get.mockResolvedValue(
        ok({
          ...makeUser({ firstName: 'Fresh' }),
          church: {
            id: 'church-1', name: 'New Name', logoUrl: 'https://x/logo.png',
            primaryColor: '#123456', secondaryColor: '#654321',
          },
        })
      );

      await useAuthStore.getState().loadToken();

      expect(api.get).toHaveBeenCalledWith('/auth/profile', { headers: { Authorization: 'Bearer tok' } });
      const s = useAuthStore.getState();
      expect(s.token).toBe('tok');
      expect(s.isLoading).toBe(false);
      expect(s.user?.firstName).toBe('Fresh');
      expect(s.church).toEqual({
        id: 'church-1', name: 'New Name', logoUrl: 'https://x/logo.png',
        primaryColor: '#123456', secondaryColor: '#654321',
      });
      expect(JSON.parse(store.get('auth_church')!).name).toBe('New Name');
      expect(JSON.parse(store.get('auth_user')!).firstName).toBe('Fresh');
    });

    it('falls back to default colours when the profile church has none', async () => {
      store.set('auth_token', 'tok');
      api.get.mockResolvedValue(ok({ ...makeUser(), church: { id: 'church-1', name: 'Plain' } }));

      await useAuthStore.getState().loadToken();

      expect(useAuthStore.getState().church).toMatchObject({
        name: 'Plain', logoUrl: null, primaryColor: '#4F46E5', secondaryColor: '#7C3AED',
      });
    });

    it('sets church to null when the refreshed user has no churchId', async () => {
      store.set('auth_token', 'tok');
      store.set('auth_church', JSON.stringify(makeChurch()));
      api.get.mockResolvedValue(ok(makeUser({ churchId: null })));

      await useAuthStore.getState().loadToken();

      expect(useAuthStore.getState().church).toBeNull();
      expect(useAuthStore.getState().user?.churchId).toBeNull();
    });

    it('keeps cached data when the background refresh fails', async () => {
      store.set('auth_token', 'tok');
      store.set('auth_user', JSON.stringify(makeUser({ firstName: 'Cached' })));
      store.set('auth_church', JSON.stringify(makeChurch()));
      api.get.mockRejectedValue(new Error('offline'));

      await useAuthStore.getState().loadToken();

      const s = useAuthStore.getState();
      expect(s.token).toBe('tok');
      expect(s.user?.firstName).toBe('Cached');
      expect(s.church?.name).toBe('Grace Chapel');
    });

    // [#24] loadToken with a 401 refresh is tested in __tests__/services/api.test.ts against
    // the real axios client, because this file mocks the api module (no interceptor runs here).
  });
});
