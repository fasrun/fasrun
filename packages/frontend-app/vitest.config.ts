import { defineConfig } from 'vitest/config';

// M3 coverage thresholds (SF-7 T011, D-1, Fasfile):
// Application shell & plugin registry lines >= 80%; core permission registry & dynamic CSP branches >= 90%.
export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      include: ['src/csp.ts', 'src/registry.ts', 'src/shell.tsx'],
      exclude: ['src/**/*.test.*'],
      thresholds: {
        lines: 80,
        'src/csp.ts': {
          branches: 90,
          lines: 90,
        },
        'src/registry.ts': {
          branches: 90,
          lines: 90,
        },
      },
    },
  },
});
