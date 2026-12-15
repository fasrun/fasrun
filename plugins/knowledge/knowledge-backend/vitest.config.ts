import { defineConfig } from 'vitest/config';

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
        'src/application/knowledge-service.ts': {
          branches: 90,
          lines: 90,
        },
      },
    },
  },
});
