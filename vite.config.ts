/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `--mode demo` builds a single self-contained HTML file (offline: AI + practice only).
export default defineConfig(({ mode }) => ({
  // GitHub Pages serves the site from /<repo>/, so the Pages workflow builds with VITE_BASE=./
  base: process.env.VITE_BASE || '/',
  envPrefix: ['VITE_', 'ADSENSE_'], // ADSENSE_* names match the documented configuration
  plugins: [react(), ...(mode === 'demo' ? [viteSingleFile()] : [])],
  build: { outDir: mode === 'demo' ? 'dist-demo' : 'dist', chunkSizeWarningLimit: 2000 },
  server: { port: 5173 },
  test: { environment: 'node', include: ['tests/**/*.test.ts'], testTimeout: 20000 },
}));
