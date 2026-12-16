import { defineConfig } from 'vitest/config';

// M3 coverage thresholds (SF-7 T011, D-4, D-5, Fasfile):
// Core M3 entry application units lines >= 80%; core event hub & unified permission/exclusion search branches >= 90%.
export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      include: [
        'src/application/assistant-service.ts',
        'src/application/contract-registry.ts',
        'src/application/docs-service.ts',
        'src/application/event-stream-hub.ts',
        'src/application/m1-contracts.ts',
        'src/application/m3-mcp-tools.ts',
        'src/application/m4-mcp-tools.ts',
        'src/application/mcp-server.ts',
        'src/application/openapi-generator.ts',
        'src/application/search-service.ts',
        'src/application/status.ts',
      ],
      exclude: ['src/**/*.test.ts', 'src/**/*.int.test.ts'],
      thresholds: {
        lines: 80,
        'src/application/assistant-service.ts': {
          branches: 90,
          lines: 90,
        },
        'src/application/docs-service.ts': {
          branches: 90,
          lines: 90,
        },
        'src/application/m4-mcp-tools.ts': {
          branches: 90,
          lines: 90,
        },
        'src/application/event-stream-hub.ts': {
          branches: 90,
          lines: 90,
        },
        'src/application/search-service.ts': {
          branches: 90,
          lines: 90,
        },
        'src/application/openapi-generator.ts': {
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
