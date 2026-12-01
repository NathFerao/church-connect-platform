import { useAuthStore, type ChurchMeta, type UserMeta } from '@/lib/stores/auth.store';
import { useThemeStore } from '@/lib/stores/theme.store';

export type Role = 'SUPER_ADMIN' | 'CHURCH_ADMIN' | 'PASTOR' | 'LEADER' | 'MEMBER';

export const ALL_ROLES: Role[] = ['SUPER_ADMIN', 'CHURCH_ADMIN', 'PASTOR', 'LEADER', 'MEMBER'];

export const church: ChurchMeta = {
  id: 'church-1',
  name: 'Grace Community Church',
  logoUrl: '/uploads/logo.png',
  primaryColor: '#112233',
  secondaryColor: '#445566',
};

export function makeUser(overrides: Partial<UserMeta> = {}): UserMeta {
  return {
    id: 'user-1',
    email: 'jane@example.com',
    firstName: 'Jane',
    lastName: 'Doe',
    role: 'MEMBER',
    churchId: church.id,
    avatarUrl: null,
    ...overrides,
  };
}

/** Puts a logged-in user (with a church) into the real auth store. */
export function loginAs(role: Role, overrides: Partial<UserMeta> = {}) {
  const user = makeUser({ role, ...overrides });
  useAuthStore.getState().setAuth(user, 'test-jwt', church);
  return user;
}

export function resetStores() {
  useAuthStore.setState({ user: null, token: null, church: null, isLoading: false });
  useThemeStore.setState({
    primary: '#4F46E5',
    secondary: '#10B981',
    logoUrl: null,
    churchName: 'Church Connect',
    isDark: false,
  });
}
