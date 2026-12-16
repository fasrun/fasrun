// Vitest config for @fasrun/fasrun-portal-web: happy-dom + axe-core full-portal tests need generous timeout under parallel CI load.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    testTimeout: 30_000,
  },
});
