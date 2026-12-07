import { configDefaults, defineConfig } from 'vitest/config';

// The scaffold fixtures contain the generated example test; they are compared, not run (SF-1 T021).
// Integration tests (*.int.test.ts) share one PostgreSQL container via @fasrun/test-utils/global-setup.
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['src/**/*.test.ts'],
          exclude: [...configDefaults.exclude, 'test/fixtures/**', 'src/**/*.int.test.ts'],
        },
      },
      {
        test: {
          name: 'integration',
          include: ['src/**/*.int.test.ts'],
          exclude: [...configDefaults.exclude, 'test/fixtures/**'],
          globalSetup: ['@fasrun/test-utils/global-setup'],
          hookTimeout: 180_000,
          testTimeout: 60_000,
        },
      },
    ],
  },
});
