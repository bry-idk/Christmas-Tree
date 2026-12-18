import { defineConfig } from 'vite';
import { wgslVitePlugin } from 'vgpu/client';

export default defineConfig({
  base: './',
  plugins: [
    wgslVitePlugin({
      minify: true
    })
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three/examples/')) {
            return 'three-addons';
          }
          if (id.includes('node_modules/three/')) {
            return 'three-core';
          }
          return undefined;
        }
      }
    }
  },
  server: {
    port: 5188,
    strictPort: true,
    host: '127.0.0.1'
  }
});
