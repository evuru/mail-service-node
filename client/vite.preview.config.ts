import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import path from 'path';

// Static, relative-path build of the public site for a shareable preview page.
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  root: path.resolve(__dirname, 'preview'),
  base: './',
  build: { outDir: path.resolve(__dirname, 'dist-preview'), emptyOutDir: true, sourcemap: false },
});
