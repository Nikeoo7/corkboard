import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // The first run downloads a small MongoDB program for the store tests.
    hookTimeout: 180_000,
    testTimeout: 30_000,
    // Set before the app code loads, so tests never read a real .env file.
    env: {
      NODE_ENV: 'test',
      CLIENT_ORIGIN: 'http://localhost:3100',
      // Tests must never reach a real database, whatever is in the developer's environment.
      MONGODB_URI: '',
    },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/index.ts'],
    },
  },
});
