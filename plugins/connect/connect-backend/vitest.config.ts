import { defineConfig } from 'vitest/config';

// Unit tests run without Docker; integration tests (*.int.test.ts) share one PostgreSQL container.
export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      include: [
        'src/application/connect-admin-routes.ts',
        'src/application/envelope-crypto.ts',
        'src/application/external-check-service.ts',
        'src/application/internal-auth.ts',
        'src/application/mcp-client-service.ts',
        'src/application/model-account-service.ts',
        'src/application/rich-media-isolation.ts',
        'src/application/status.ts',
        'src/application/token-hub-adapter.ts',
        'src/application/webhook-delivery-service.ts',
      ],
      exclude: ['src/**/*.test.ts', 'src/**/*.int.test.ts'],
      thresholds: {
        lines: 85,
        'src/application/internal-auth.ts': { lines: 95, branches: 90 },
        'src/application/external-check-service.ts': { lines: 90 },
        'src/application/rich-media-isolation.ts': { lines: 90 },
        'src/application/webhook-delivery-service.ts': { lines: 85 },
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
