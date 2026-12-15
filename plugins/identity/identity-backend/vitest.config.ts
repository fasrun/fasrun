import { defineConfig } from 'vitest/config';

// Unit tests run without Docker; integration tests (*.int.test.ts) share one PostgreSQL container.
export default defineConfig({
  test: {
    projects: [
      { test: { name: 'unit', include: ['src/**/*.test.ts'], exclude: ['src/**/*.int.test.ts'] } },
      {
        test: {
          name: 'integration',
          include: ['src/**/*.int.test.ts'],
          globalSetup: ['@fasrun/test-utils/global-setup'],
          hookTimeout: 180_000,
          testTimeout: 60_000,
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['src/application/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/**/*.int.test.ts'],
      thresholds: {
        'src/application/service-account-service.ts': { lines: 90, branches: 90 },
        'src/application/member-offboarding-service.ts': { lines: 90, branches: 90 },
        'src/application/directory-sync-service.ts': { lines: 90 },
        'src/application/identity-admin-routes.ts': { lines: 80 },
        'src/application/personal-settings-service.ts': { lines: 90, branches: 90 },
        'src/application/platform-admin-service.ts': { lines: 90, branches: 90 },
        'src/application/personal-and-platform-routes.ts': { lines: 80 },
      },
    },
  },
});
