/**
 * Runs before each test file, before any app code is imported, so that
 * src/config/constants.ts picks these values up.
 */
if (process.env.__TEST_DATABASE_READY__ !== '1' || !/test/i.test(process.env.DATABASE_URL ?? '')) {
  throw new Error('Refusing to run: DATABASE_URL is not the test database. Run the tests with `npm test`.');
}

process.env.TZ = 'UTC';
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret';
process.env.JWT_EXPIRES_IN = '1h';
process.env.FRONTEND_URL = 'http://frontend.test';
process.env.API_URL = 'http://api.test/api/v1';
// Fake Google credentials so the OAuth strategy is registered. No request
// ever reaches Google: the tests only check the redirect the API issues.
process.env.GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret';
// Never talk to a real Redis from the tests.
delete process.env.REDIS_URL;
delete process.env.REDIS_HOST;
delete process.env.MOBILE_REDIRECT_SCHEMES;
