import { defineConfig } from 'vitest/config';

// v1 compatibility suite. See test/README.md.
export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    setupFiles: ['test/helpers/env.ts'],
    // One shared MongoDB database and SMTP sink, so run files one after another.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
