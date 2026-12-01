/** Spy version of `react-hot-toast`, installed globally in tests/setup.ts. */
import { vi } from 'vitest';

const toast = Object.assign(vi.fn(), {
  success: vi.fn(),
  error: vi.fn(),
  loading: vi.fn(),
  dismiss: vi.fn(),
  promise: vi.fn(),
});

export default toast;
export { toast };
export const Toaster = () => null;
