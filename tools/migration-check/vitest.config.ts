import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    globalSetup: ['@fasrun/test-utils/global-setup'],
    testTimeout: 60_000,
  },
});
