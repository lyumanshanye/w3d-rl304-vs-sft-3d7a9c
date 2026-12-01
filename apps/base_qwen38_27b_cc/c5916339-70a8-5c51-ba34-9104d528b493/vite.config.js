import { defineConfig } from 'vite';
export default defineConfig({
  base: './',
  server: { host: '127.0.0.1', port: 46175, strictPort: true },
  preview: { host: '127.0.0.1', port: 46175, strictPort: true },
  build: { target: 'es2020' }
});
