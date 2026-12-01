/**
 * Runs in every test file after Jest is ready.
 */
import prisma from '../../src/config/database';

// Rate limiting is tested on its own in tests/api/rate-limit.test.ts.
// Everywhere else it is switched off so many requests from one test file
// don't trip it.
jest.mock('../../src/middleware/rateLimiter', () => {
  const passThrough = (_req: unknown, _res: unknown, next: () => void) => next();
  return { apiLimiter: passThrough, authLimiter: passThrough };
});

// Never send real email. Tests read the captured calls from this mock.
jest.mock('../../src/config/email', () => {
  const actual = jest.requireActual('../../src/config/email');
  return { ...actual, sendEmail: jest.fn().mockResolvedValue(true) };
});

// Keep test output readable: the API logs every request and handled error.
// Set TEST_VERBOSE=1 to see the logs when debugging a failure.
if (!process.env.TEST_VERBOSE) {
  jest.mock('morgan', () => () => (_req: unknown, _res: unknown, next: () => void) => next());
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
}

afterAll(async () => {
  await prisma.$disconnect();
});
