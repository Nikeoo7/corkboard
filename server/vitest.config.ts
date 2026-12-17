import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // Set before the app code loads, so tests never read a real .env file.
    env: {
      NODE_ENV: 'test',
      CLIENT_ORIGIN: 'http://localhost:3100',
    },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/index.ts'],
    },
  },
});
