/**
 * Uses the real rate limiters (every other test file replaces them with a
 * pass-through). Tests run with NODE_ENV=test, so the production limits apply.
 */
jest.unmock('../../src/middleware/rateLimiter');

import { api, createWorld, PASSWORD, resetDb, World } from '../helpers/fixtures';

let w: World;

beforeAll(async () => {
  await resetDb();
  w = await createWorld();
});

describe('login rate limit', () => {
  it('does not count successful logins', async () => {
    for (let i = 0; i < 25; i++) {
      const res = await api().post('/api/v1/auth/login').send({ email: w.memberA.email, password: PASSWORD });
      expect(res.status).toBe(200);
    }
  });

  it('blocks an IP after 20 failed logins in 15 minutes', async () => {
    for (let i = 0; i < 20; i++) {
      const res = await api().post('/api/v1/auth/login').send({ email: w.memberA.email, password: 'wrong-pass' });
      expect(res.status).toBe(401);
    }
    const blocked = await api().post('/api/v1/auth/login').send({ email: w.memberA.email, password: PASSWORD });
    expect(blocked.status).toBe(429);
  });
});

describe('general API rate limit', () => {
  it('sends standard RateLimit headers', async () => {
    const res = await api().get('/api/v1/auth/profile');
    expect(res.headers['ratelimit-limit']).toBe('500');
  });

  it('does not apply to /health', async () => {
    const res = await api().get('/health');
    expect(res.headers['ratelimit-limit']).toBeUndefined();
  });
});
