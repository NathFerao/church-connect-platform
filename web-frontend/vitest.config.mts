import { defineConfig, type Plugin } from 'vitest/config';
import { fileURLToPath } from 'node:url';

const srcDir = fileURLToPath(new URL('./src', import.meta.url));

/**
 * src/lib/api.ts lazily calls `require('./stores/auth.store')` inside its axios
 * interceptors. Next's bundler resolves that require to the same module
 * instance the app uses. Under Vitest, `require` is Node's native CJS loader,
 * which cannot resolve the extension-less .ts path (and would load a second,
 * separate store instance even if it could). This test-only transform swaps
 * the require for a static ESM namespace import so tests behave like the
 * bundled app. It does not modify any file on disk.
 */
function shareAuthStoreRequire(): Plugin {
  return {
    name: 'test:share-auth-store-require',
    enforce: 'pre',
    transform(code, id) {
      const file = id.replace(/\\/g, '/').split('?')[0];
      if (!file.endsWith('/src/lib/api.ts')) return null;
      const pattern = /require\(\s*['"]\.\/stores\/auth\.store['"]\s*\)/g;
      if (!pattern.test(code)) return null;
      return {
        code:
          `import * as __authStoreModule from './stores/auth.store';\n` +
          code.replace(pattern, '__authStoreModule'),
        map: null,
      };
    },
  };
}

export default defineConfig({
  plugins: [shareAuthStoreRequire()],
  resolve: {
    alias: { '@': srcDir },
  },
  esbuild: {
    // Match tsconfig "jsx": "react-jsx" (React 19 automatic runtime)
    jsx: 'automatic',
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup-env.ts', './tests/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
    clearMocks: true,
    // Form tests type with user-event key by key; give slow Windows machines headroom.
    testTimeout: 20_000,
    env: {
      // Keep the API base deterministic regardless of a developer's shell env.
      // An empty value makes the app fall back to http://localhost:5000/api/v1.
      NEXT_PUBLIC_API_BASE: '',
    },
  },
});
