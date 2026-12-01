/**
 * Controllable stand-in for `next/navigation`, installed globally in tests/setup.ts.
 *
 * Tests import `router`, `setPathname`, `setSearchParams` and `setParams` from
 * here to drive and inspect navigation.
 */
import { vi } from 'vitest';

export const router = {
  push: vi.fn(),
  replace: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
  refresh: vi.fn(),
  prefetch: vi.fn(),
};

let pathname = '/';
let searchParams = new URLSearchParams();
let params: Record<string, string> = {};

export function setPathname(p: string) {
  pathname = p;
}

export function setSearchParams(init: string | Record<string, string>) {
  searchParams = new URLSearchParams(init);
}

export function setParams(p: Record<string, string>) {
  params = p;
}

export function resetNavigation() {
  Object.values(router).forEach((fn) => fn.mockReset());
  pathname = '/';
  searchParams = new URLSearchParams();
  params = {};
}

export const useRouter = () => router;
export const usePathname = () => pathname;
export const useSearchParams = () => searchParams;
export const useParams = () => params;
export const redirect = vi.fn();
export const notFound = vi.fn();
