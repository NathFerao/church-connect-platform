/**
 * Backend test configuration. Run with `npm test` (see tests/README.md).
 *
 * The API tests run against a real, throwaway PostgreSQL database that
 * tests/setup/global-setup.mjs starts and migrates automatically.
 */
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/tests'],
  testMatch: ['**/*.test.ts'],
  transform: {
    '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/tests/tsconfig.json' }],
  },
  globalSetup: '<rootDir>/tests/setup/global-setup.mjs',
  globalTeardown: '<rootDir>/tests/setup/global-teardown.mjs',
  setupFiles: ['<rootDir>/tests/setup/env.ts'],
  setupFilesAfterEnv: ['<rootDir>/tests/setup/after-env.ts'],
  // All test files share one database, so run them one at a time.
  maxWorkers: 1,
  testTimeout: 30000,
};
