import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  // The Express API. In development the browser never talks to it directly:
  // Vite proxies every /api/* request, so the session cookie stays first-party.
  // In production Express serves the built client itself (same origin).
  const apiUrl = (env.API_URL || 'http://localhost:4000').replace(/\/$/, '');

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    server: {
      port: Number(env.PORT) || 3000,
      strictPort: true,
      proxy: {
        '/api': {
          target: apiUrl,
          changeOrigin: false,
          // Large slide decks on slow connections can take a while to upload,
          // and chat answers stream for a while.
          timeout: 300_000,
          proxyTimeout: 300_000,
        },
      },
    },
    preview: { port: 3000 },
    build: { outDir: 'dist', sourcemap: false, chunkSizeWarningLimit: 700 },
  };
});
