import { defineConfig } from 'vitest/config';
import path from 'node:path';
export default defineConfig({
  resolve: { alias: { '@shared': path.resolve('shared'), '@': path.resolve('src') } },
  test: { include: ['tests/{unit,security,integration}/**/*.test.ts'], testTimeout: 20_000 },
});
