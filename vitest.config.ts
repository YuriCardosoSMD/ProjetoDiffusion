import path from 'node:path';
import { defineConfig } from 'vitest/config';

// Config separada do vite.config.ts para não carregar React/Tailwind nos testes.
export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    coverage: {
      provider: 'v8',
      include: ['src/services/grading.ts'],
      reporter: ['text', 'html'],
      // Ramo `typeof s.normalize` (navegadores muito antigos) não é testável em Node.
      thresholds: { lines: 100, functions: 100, branches: 95, statements: 100 },
    },
  },
});
