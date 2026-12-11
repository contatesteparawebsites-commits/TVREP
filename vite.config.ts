import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './',
  server: {
    host: '0.0.0.0',
    allowedHosts: ['.e2b.app'],
    port: 5173,
    proxy: {
      '/tv90-api': {
        target: 'https://tv90.com.br',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/tv90-api/, ''),
      },
      '/ponte': {
        target: 'https://tv90.com.br',
        changeOrigin: true,
        secure: true,
        ws: true,
      },
    },
  },
});
