/**
 * Stand-in for the axios instance exported by src/services/api.ts.
 * Use in a test file with:
 *   jest.mock('../../src/services/api', () => require('../helpers/apiMock'));
 * then grab it with `import api from '../../src/services/api'` and cast to MockApi.
 */
const api = {
  get: jest.fn(),
  post: jest.fn(),
  put: jest.fn(),
  patch: jest.fn(),
  delete: jest.fn(),
};

export type MockApi = typeof api;

export default api;
