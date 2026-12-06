import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { readFileSync } from 'node:fs';

export default defineConfig(({ command }) => {
  // Tauri sets the target platform for its frontend build; local previews use
  // the host's. Selects the platform appearance in platform.css and the icon
  // set: SF Symbols on macOS, Fluent on Windows, Lucide on Linux and the web.
  const target = process.env.TAURI_ENV_PLATFORM;
  const host = command === 'serve' ? process.platform : undefined;
  const platform = ({ darwin: 'mac', windows: 'windows', win32: 'windows', linux: 'linux' } as Record<string, string>)[target ?? host ?? ''] ?? 'web';
  const version = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version as string;
  const icons = ({ mac: 'macos.tsx', windows: 'fluent.tsx' } as Record<string, string>)[platform] ?? 'lucide.ts';
  return {
    define: { __DOWNWRITE_PLATFORM__: JSON.stringify(platform), __DOWNWRITE_VERSION__: JSON.stringify(version) },
    plugins: [react(), tailwindcss()],
    resolve: { alias: {
      '@downwrite-icons': new URL(`./src/icons/${icons}`, import.meta.url).pathname,
      '@': new URL('./src', import.meta.url).pathname,
    } },
    // Rust sources and build output change during desktop builds; they aren't part of the frontend.
    server: { port: 1420, strictPort: true, host: '127.0.0.1', watch: { ignored: ['**/src-tauri/**'] } },
    clearScreen: false,
  };
});
