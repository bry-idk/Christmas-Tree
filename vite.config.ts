import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    port: 5188,
    strictPort: true,
    host: '127.0.0.1'
  }
});
