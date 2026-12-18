import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    testTimeout: 20_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts'],
      thresholds: {
        lines: 80,
        'src/manifest.ts': { lines: 90, branches: 90 },
        'src/capability-registry.ts': { lines: 90 },
        'src/lifecycle-manager.ts': { lines: 85, branches: 85 },
      },
    },
  },
});
