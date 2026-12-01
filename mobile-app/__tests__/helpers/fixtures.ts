import type { Church, User } from '../../src/stores/auth.store';

/** Wraps a list in the backend's paginated envelope: { success, data: { data, pagination } }. */
export function paginated<T>(items: T[], total = items.length) {
  return {
    data: {
      success: true,
      data: {
        data: items,
        pagination: { page: 1, limit: 50, total, totalPages: 1 },
      },
    },
  };
}

/** Wraps a single payload in the backend's { success, data } envelope as axios returns it. */
export function ok<T>(payload: T) {
  return { data: { success: true, data: payload } };
}

/** Builds an axios-style error carrying a backend error body. */
export function apiError(status: number, error: string) {
  return Object.assign(new Error(error), { response: { status, data: { success: false, error } } });
}

export const ROLES = ['SUPER_ADMIN', 'CHURCH_ADMIN', 'PASTOR', 'LEADER', 'MEMBER'] as const;
export const CREATOR_ROLES = ['SUPER_ADMIN', 'CHURCH_ADMIN', 'PASTOR', 'LEADER'] as const;

export function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-1',
    email: 'jane@example.com',
    firstName: 'Jane',
    lastName: 'Doe',
    role: 'MEMBER',
    churchId: 'church-1',
    phone: null,
    bio: null,
    avatarUrl: null,
    ...overrides,
  };
}

export function makeChurch(overrides: Partial<Church> = {}): Church {
  return {
    id: 'church-1',
    name: 'Grace Chapel',
    logoUrl: null,
    primaryColor: '#FF0000',
    secondaryColor: '#00FF00',
    ...overrides,
  };
}

/** One page of a paginated list: { success, data: { data, pagination: { page, limit, total, totalPages } } }. */
export function pageOf<T>(items: T[], page: number, totalPages: number, total = items.length, limit = 20) {
  return {
    data: {
      success: true,
      data: { data: items, pagination: { page, limit, total, totalPages } },
    },
  };
}
