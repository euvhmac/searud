import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type ProxyOptions } from 'vite';

// Forwards to the server WITHOUT rewriting the Host header. Vite's string shorthand
// ('/api': 'http://...') sets changeOrigin: true, which would make the server see
// "localhost:8080"; the canonical host redirect (spec 2.7) compares Host with PUBLIC_URL
// ("localhost:5173") and would bounce every proxied request in a loop.
const toServer = (options: ProxyOptions = {}): ProxyOptions => ({
  target: 'http://localhost:8080',
  changeOrigin: false,
  ...options,
});

export default defineConfig({
  // The router plugin generates src/routeTree.gen.ts and must run before the React plugin.
  plugins: [
    tanstackRouter({
      target: 'react',
      autoCodeSplitting: true,
      routeFileIgnorePattern: '\\.test\\.tsx?$',
    }),
    react(),
  ],
  build: {
    // No asset becomes a data: URL: the server's CSP (font-src falls back to default-src 'self')
    // would block a font inlined that way (I2 spec, 1.3 and 4.5). The one exception is explicit:
    // the design system page imports favicon.ico with `?inline` to show its frames, and images
    // may be data: URLs (img-src 'self' data: blob:).
    assetsInlineLimit: 0,
  },
  server: {
    // PUBLIC_URL and the OAuth redirect URIs point at this port, so never fall back to another one.
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': toServer(),
      '/auth': toServer(),
      '/health': toServer(),
      '/ws': toServer({ ws: true }),
    },
  },
});
