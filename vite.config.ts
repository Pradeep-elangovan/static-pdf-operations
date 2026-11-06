import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative base so the build works under https://<user>.github.io/<repo>/ without extra config.
export default defineConfig({
  base: './',
  plugins: [react()],
  optimizeDeps: { exclude: ['pdfjs-dist'] },
  build: { target: 'esnext' },
});
