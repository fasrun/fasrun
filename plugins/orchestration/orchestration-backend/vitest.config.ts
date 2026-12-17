import { defineConfig } from 'vitest/config';

// Unit tests run without Docker; integration tests (*.int.test.ts) share one PostgreSQL container.
// Coverage thresholds enforce Fasfile / SF-5 T018 requirements: application lines >= 80%, validator & taint engine branches >= 90%.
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
        'src/application/validator/**/*.ts': {
          branches: 90,
        },
        'src/application/data-flow-engine.ts': {
          branches: 90,
        },
        'src/application/team-orchestration-service.ts': {
          branches: 90,
        },
        'src/application/schedule-rule-service.ts': {
          branches: 90,
        },
        'src/application/proactive-work-service.ts': {
          branches: 90,
        },
        'src/application/risk-merge-engine.ts': {
          branches: 90,
        },
        'src/application/risk-merge-service.ts': {
          branches: 90,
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
