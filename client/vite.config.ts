import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    port: 7173,
    proxy: {
      '/v1': { target: 'http://localhost:4001', changeOrigin: true },
      '/v2': { target: 'http://localhost:4001', changeOrigin: true },
      '/health': { target: 'http://localhost:4001', changeOrigin: true },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
});
