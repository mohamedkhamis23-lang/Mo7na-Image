import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const rawBase = (process.env.BASE_PATH ?? process.env.VITE_BASE_PATH ?? '/image').trim();
const basePath =
  !rawBase || rawBase === '/'
    ? ''
    : `${rawBase.startsWith('/') ? rawBase : `/${rawBase}`}`.replace(/\/+$/, '');

const viteBase = basePath ? `${basePath}/` : '/';
const apiTarget = `http://127.0.0.1:${process.env.PORT || 4002}`;

export default defineConfig({
  base: viteBase,
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      [`${basePath}/api`]: {
        target: apiTarget,
        changeOrigin: true,
      },
      [`${basePath}/uploads`]: {
        target: apiTarget,
        changeOrigin: true,
      },
    },
  },
});
