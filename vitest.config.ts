import { defineConfig } from 'vitest/config';

// I test riguardano solo il core puro: ambiente Node, nessun DOM.
export default defineConfig({
  test: {
    include: ['src/lib/core/**/*.test.ts'],
    environment: 'node',
  },
});
