import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': { target: 'http://localhost:3001', xfwd: true },
      '/mcp': { target: 'http://localhost:3001', xfwd: true },
      '/.well-known': { target: 'http://localhost:3001', xfwd: true },
      '/oauth': { target: 'http://localhost:3001', xfwd: true }
    }
  },
  build: { outDir: 'dist' }
});
