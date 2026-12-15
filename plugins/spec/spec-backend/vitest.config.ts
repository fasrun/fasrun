import { defineConfig } from 'vitest/config';

// Unit tests run without Docker; integration tests (*.int.test.ts) share one PostgreSQL container.
// Coverage thresholds enforce Fasfile / SF-6 T012 requirements: scope-check branches >= 90%, application units lines >= 80%.
export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      include: [
        'src/application/drift-detection-service.ts',
        'src/application/execution-scope-check.ts',
        'src/application/fasfile-service.ts',
        'src/application/spec-archive-step.ts',
        'src/application/spec-routes.ts',
      ],
      exclude: ['src/**/*.test.ts', 'src/**/*.int.test.ts'],
      thresholds: {
        lines: 80,
        'src/application/drift-detection-service.ts': {
          branches: 90,
          lines: 85,
        },
        'src/application/execution-scope-check.ts': {
          branches: 90,
          lines: 90,
        },
        'src/application/spec-archive-step.ts': {
          lines: 85,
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
