import { defineConfig } from 'vitest/config';

// M3 coverage thresholds (SF-7 T011, D-7, Fasfile):
// Application observability services lines >= 80%; core trace/team permission filtering in insight-service >= 90% branches.
export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      include: ['src/application/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/**/*.int.test.ts'],
      thresholds: {
        'src/application/**/*.ts': {
          lines: 80,
        },
        'src/application/insight-service.ts': {
          branches: 90,
          lines: 90,
        },
        'src/application/usage-insight-service.ts': {
          branches: 90,
          lines: 90,
        },
        'src/application/product-telemetry-service.ts': {
          branches: 90,
          lines: 90,
        },
      },
    },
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
  },
});
