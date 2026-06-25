/// <reference types='vitest' />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'path';

export default defineConfig(() => ({
  root: import.meta.dirname,
  // base must match the portal nginx proxy path for this app.
  // Without this, absolute asset paths like /assets/index.js resolve against
  // the portal origin instead of notes-frontend's own nginx container.
  base: '/apps/notes/',
  cacheDir: '../../../node_modules/.vite/apps/notes/frontend',
  server: {
    port: 4200,
    host: 'localhost',
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, '/api/notes-api'),
      },
    },
  },
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@gcp-portal/ui/styles': resolve(__dirname, '../../../libs/ui/src/styles.css'),
    },
  },
  // Uncomment this if you are using workers.
  // worker: {
  //  plugins: [],
  // },
  build: {
    outDir: './dist',
    emptyOutDir: true,
    reportCompressedSize: true,
    // base must match the nginx proxy path so absolute asset URLs work
    // when the app is embedded as an iframe via /apps/notes/ in the portal
    commonjsOptions: {
      transformMixedEsModules: true,
    },
  },
  test: {
    name: 'notes-frontend',
    watch: false,
    globals: true,
    environment: 'jsdom',
    include: ['{src,tests}/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    reporters: ['default'],
    coverage: {
      reportsDirectory: './test-output/vitest/coverage',
      provider: 'v8' as const,
    },
  },
}));
