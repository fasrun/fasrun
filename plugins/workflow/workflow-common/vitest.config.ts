import { defineConfig } from 'vitest/config';

// Enforces M1 coverage thresholds (Fasfile / SF-5 T018): condition evaluator branches >= 90%, package lines >= 80%.
export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts'],
      thresholds: {
        lines: 80,
        'src/condition.ts': {
          branches: 90,
          lines: 85,
        },
      },
    },
  },
});
