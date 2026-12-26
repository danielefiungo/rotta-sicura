import { defineConfig } from 'vitest/config';

// base './' rende la build valida sia alla radice sia sotto un percorso di progetto.
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 900, assetsInlineLimit: 0 },
  test: { include: ['test/**/*.test.ts'], environment: 'node' },
});
