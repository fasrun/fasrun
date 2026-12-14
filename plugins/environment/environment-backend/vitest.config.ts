import { defineConfig } from 'vitest/config';

// Unit tests run without Docker; integration tests (*.int.test.ts) share one PostgreSQL container.
// Coverage thresholds enforce Fasfile / SF-6 T012 requirements: application lines >= 80%, scheduler/sandbox/sequence branches >= 90%.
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
        'src/application/scheduler-policy.ts': {
          branches: 90,
          lines: 90,
        },
        'src/application/sandbox-policy.ts': {
          branches: 90,
          lines: 85,
        },
        'src/application/stream-sequence.ts': {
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
