import { ApiResponse, PaginatedResponse, PaginationParams } from '../types';
import { BadRequestError } from './errors';

export const successResponse = <T>(
  data: T,
  message?: string
): ApiResponse<T> => {
  return {
    success: true,
    message,
    data,
  };
};

export const errorResponse = (
  error: string,
  errors?: any[]
): ApiResponse => {
  return {
    success: false,
    error,
    errors,
  };
};

export const paginatedResponse = <T>(
  data: T[],
  params: PaginationParams,
  total: number
): PaginatedResponse<T> => {
  return {
    data,
    pagination: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages: Math.ceil(total / params.limit),
    },
  };
};

/**
 * Keeps only the listed keys of a request body. Use it before passing client
 * data to Prisma, so fields like churchId, authorId or isFeatured can't be
 * set by whoever sends the request, and unknown keys don't cause a 500.
 */
export const pickFields = <K extends string>(
  data: Record<string, any> | undefined | null,
  allowed: readonly K[]
): Partial<Record<K, any>> => {
  const result: Partial<Record<K, any>> = {};
  if (!data) return result;
  for (const key of allowed) {
    if (Object.prototype.hasOwnProperty.call(data, key) && data[key] !== undefined) {
      result[key] = data[key];
    }
  }
  return result;
};

export const generateSlug =(text: string): string => {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
};

/** Fields each list endpoint may be sorted by (`?sortBy=`). */
export const SORTABLE_FIELDS = {
  announcement: ['createdAt', 'updatedAt', 'title', 'priority', 'publishAt', 'expiresAt'],
  prayer: ['createdAt', 'updatedAt', 'title', 'category', 'status', 'answeredAt'],
  testimony: ['createdAt', 'updatedAt', 'title', 'category', 'isFeatured'],
  event: ['startTime', 'endTime', 'createdAt', 'updatedAt', 'title', 'type'],
  user: ['createdAt', 'firstName', 'lastName', 'email', 'role', 'isActive'],
} as const;

/** Largest page any list endpoint returns. Bigger `?limit=` values are clamped to it. */
export const MAX_PAGE_LIMIT = 200;

export const parseQueryParams = (
  query: any,
  sortableFields?: readonly string[],
  defaults: { limit?: number; sortBy?: string; sortOrder?: 'asc' | 'desc' } = {}
): PaginationParams => {
  const sortBy =
    typeof query.sortBy === 'string' && query.sortBy !== '' ? query.sortBy : defaults.sortBy;
  if (sortBy !== undefined && sortableFields && !sortableFields.includes(sortBy)) {
    throw new BadRequestError(
      `Cannot sort by "${sortBy}". Allowed: ${sortableFields.join(', ')}`
    );
  }

  const page = parseInt(query.page);
  const limit = parseInt(query.limit);
  const sortOrder =
    query.sortOrder === 'desc' || query.sortOrder === 'asc'
      ? query.sortOrder
      : (defaults.sortOrder ?? 'asc');

  return {
    page: page >= 1 ? page : 1,
    limit: limit >= 1 ? Math.min(limit, MAX_PAGE_LIMIT) : (defaults.limit ?? 10),
    sortBy,
    sortOrder,
  };
};