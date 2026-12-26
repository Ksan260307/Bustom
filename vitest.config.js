import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    // The same words on every machine, whatever language it is in.
    setupFiles: ['tests/helpers/language.js'],
    reporters: ['default'],
  },
});
