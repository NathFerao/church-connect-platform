/**
 * Pure functions: no database or HTTP involved.
 */
import { generateSlug, paginatedResponse, parseQueryParams, successResponse, errorResponse, MAX_PAGE_LIMIT } from '../../src/utils/helpers';
import { AppError, BadRequestError, ConflictError, ForbiddenError, NotFoundError, UnauthorizedError } from '../../src/utils/errors';
import { appendToken, DEFAULT_MOBILE_REDIRECT, isAllowedMobileRedirect, resolveMobileRedirect } from '../../src/utils/oauth';

describe('generateSlug', () => {
  it.each([
    ['Grace Community Church', 'grace-community-church'],
    ['  St. Mary’s  Parish!! ', 'st-marys-parish'],
    ['New_Hope -- Chapel', 'new-hope-chapel'],
    ['ÉGLISE 2024', 'glise-2024'],
  ])('%s → %s', (input, expected) => {
    expect(generateSlug(input)).toBe(expected);
  });
});

describe('parseQueryParams', () => {
  it('defaults to page 1, limit 10, ascending', () => {
    expect(parseQueryParams({})).toEqual({ page: 1, limit: 10, sortBy: undefined, sortOrder: 'asc' });
  });

  it('parses numbers and only accepts desc as an alternative order', () => {
    expect(parseQueryParams({ page: '3', limit: '25', sortBy: 'title', sortOrder: 'desc' })).toEqual({
      page: 3,
      limit: 25,
      sortBy: 'title',
      sortOrder: 'desc',
    });
    expect(parseQueryParams({ sortOrder: 'DROP TABLE' }).sortOrder).toBe('asc');
    expect(parseQueryParams({ page: 'abc' }).page).toBe(1);
  });

  it('caps limit at MAX_PAGE_LIMIT (200)', () => {
    expect(MAX_PAGE_LIMIT).toBe(200);
    expect(parseQueryParams({ limit: '100000' }).limit).toBe(200);
    expect(parseQueryParams({ limit: '200' }).limit).toBe(200);
    expect(parseQueryParams({ limit: '199' }).limit).toBe(199);
  });

  it('falls back to defaults for zero or negative page/limit', () => {
    expect(parseQueryParams({ page: '0', limit: '-5' })).toMatchObject({ page: 1, limit: 10 });
  });

  it('uses the given defaults when the query leaves things out', () => {
    expect(parseQueryParams({}, ['createdAt'], { limit: 50, sortBy: 'createdAt', sortOrder: 'desc' })).toEqual({
      page: 1,
      limit: 50,
      sortBy: 'createdAt',
      sortOrder: 'desc',
    });
  });

  it('rejects a sort field outside the allowlist', () => {
    expect(() => parseQueryParams({ sortBy: 'password' }, ['createdAt'])).toThrow(
      expect.objectContaining({ statusCode: 400 })
    );
  });
  // [#16] The API behaviour for unknown sort fields is tested in tests/api/list-sorting.test.ts.
});

describe('response helpers', () => {
  it('build the standard success and error shapes', () => {
    expect(successResponse({ a: 1 }, 'ok')).toEqual({ success: true, message: 'ok', data: { a: 1 } });
    expect(errorResponse('bad', [{ field: 'x' }])).toEqual({ success: false, error: 'bad', errors: [{ field: 'x' }] });
  });

  it('paginatedResponse computes totalPages', () => {
    expect(paginatedResponse([1, 2], { page: 2, limit: 2 }, 5)).toEqual({
      data: [1, 2],
      pagination: { page: 2, limit: 2, total: 5, totalPages: 3 },
    });
    expect(paginatedResponse([], { page: 1, limit: 10 }, 0).pagination.totalPages).toBe(0);
  });
});

describe('error classes', () => {
  it.each([
    [BadRequestError, 400],
    [UnauthorizedError, 401],
    [ForbiddenError, 403],
    [NotFoundError, 404],
    [ConflictError, 409],
  ])('%p has status %i and is an AppError', (ErrorClass, status) => {
    const err = new ErrorClass('msg');
    expect(err).toBeInstanceOf(AppError);
    expect(err.statusCode).toBe(status);
    expect(err.message).toBe('msg');
  });
});

describe('mobile OAuth redirect checks', () => {
  // NODE_ENV=test: only the churchconnect scheme is allowed (exp/exps are development-only).
  it.each(['churchconnect://auth/callback', 'CHURCHCONNECT://auth/callback', 'churchconnect:///auth/callback'])(
    'allows %s',
    (uri) => expect(isAllowedMobileRedirect(uri)).toBe(true)
  );

  it.each([
    'https://evil.example/callback',
    'http://localhost:3000',
    'javascript:alert(1)',
    '//evil.example',
    'churchconnect.evil.example://x',
    'churchconnect://user:pass@evil.example',
    'exp://192.168.0.10:8081/--/auth/callback',
    '',
    'not a url',
  ])('refuses %s', (uri) => expect(isAllowedMobileRedirect(uri)).toBe(false));

  it('resolveMobileRedirect falls back to the default for missing or refused URIs', () => {
    expect(resolveMobileRedirect(undefined)).toBe(DEFAULT_MOBILE_REDIRECT);
    expect(resolveMobileRedirect('https://evil.example')).toBe(DEFAULT_MOBILE_REDIRECT);
    expect(resolveMobileRedirect('churchconnect://other/path')).toBe('churchconnect://other/path');
  });

  it('appendToken adds the token as a query parameter', () => {
    expect(appendToken('churchconnect://auth/callback', 'abc')).toBe('churchconnect://auth/callback?token=abc');
    expect(appendToken('churchconnect://auth/callback?x=1', 'abc')).toBe('churchconnect://auth/callback?x=1&token=abc');
  });
});
