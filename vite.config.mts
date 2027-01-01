/// <reference types='vitest' />
import * as path from 'node:path';
import { configDefaults, defineConfig } from 'vitest/config';

/**
 * Test-only Vite config (the app is built by Expo and Gradle, not Vite). `pnpm test` runs
 * `vitest run` against it.
 *
 * Two projects. Pure logic under `src/**` runs in node. Rendered code (the component kit, the
 * screens under `src/features/**`, the navigator) runs in jsdom with `react-native` aliased to
 * `test-support/react-native-dom.tsx` (plain DOM elements) and `lucide-react-native` to
 * `test-support/lucide-react-native.tsx`, so `@testing-library/react` can render and tap them.
 * A `.tsx` test opts into jsdom by living in one of the `RENDERED` folders.
 */
const RENDERED = [
  'src/components/**',
  'src/features/**/*.test.tsx',
  'src/navigation/**',
  'src/i18n/pseudo.test.tsx',
];

export default defineConfig({
  cacheDir: 'node_modules/.vite/stockkart-shop',
  esbuild: { jsx: 'automatic' },
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: {
      'react-native': path.resolve(__dirname, 'test-support/react-native-dom.tsx'),
      'lucide-react-native': path.resolve(__dirname, 'test-support/lucide-react-native.tsx'),
      // --- parity: reports --- (the report charts draw with `react-native-svg`)
      'react-native-svg': path.resolve(__dirname, 'test-support/react-native-svg.tsx'),
      // --- end parity: reports ---
    },
  },
  test: {
    name: 'stockkart-shop',
    watch: false,
    globals: false,
    reporters: ['default'],
    env: {
      // `src/config.ts` throws on import without an https:// URL.
      EXPO_PUBLIC_API_URL: 'https://api.test.invalid/api/v1',
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          include: [
            'src/**/*.{test,spec}.{ts,tsx}',
            'packages/*/src/**/*.test.ts',
            'plugins/*.test.mjs',
            'scripts/*.test.mjs',
            'app.config.test.mjs',
          ],
          exclude: [...configDefaults.exclude, ...RENDERED],
        },
      },
      {
        extends: true,
        test: {
          name: 'jsdom',
          environment: 'jsdom',
          // Screen tests wait on several loads; with every file running at once 5 s is too tight.
          testTimeout: 15000,
          setupFiles: ['test-support/jsdom-setup.ts'],
          include: RENDERED.map((glob) =>
            glob.endsWith('.tsx') ? glob : `${glob}/*.{test,spec}.{ts,tsx}`,
          ),
        },
      },
    ],
  },
});
