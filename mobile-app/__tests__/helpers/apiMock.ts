/**
 * Stand-in for the axios instance exported by src/services/api.ts.
 * Use in a test file with:
 *   jest.mock('../../src/services/api', () => require('../helpers/apiMock'));
 * then grab it with `import api from '../../src/services/api'` and cast to MockApi.
 *
 * The URL constants (API_BASE_URL, API_ORIGIN, getOrigin) are the real ones, so code that
 * builds full URLs from them (e.g. src/utils/assetUrl.ts) behaves as it does in the app.
 */
const actual = jest.requireActual('../../src/services/api');

const api = {
  get: jest.fn(),
  post: jest.fn(),
  put: jest.fn(),
  patch: jest.fn(),
  delete: jest.fn(),
};

export type MockApi = typeof api;

export const API_BASE_URL: string = actual.API_BASE_URL;
export const API_ORIGIN: string = actual.API_ORIGIN;
export const getOrigin: (url: string) => string = actual.getOrigin;

export default api;
