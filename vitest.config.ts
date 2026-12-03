import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: { environment: 'jsdom', include: ['src/**/*.test.ts'] },
  // Tests use the platform-neutral icon set, as tsconfig.json does.
  resolve: { alias: { '@downwrite-icons': new URL('./src/icons/lucide.ts', import.meta.url).pathname, '@': new URL('./src', import.meta.url).pathname } },
});
