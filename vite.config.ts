import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

export default defineConfig({
  plugins: [react(), {
    name: 'magic-tree-dev-entry',
    transformIndexHtml(html, context) {
      // Production pages load the Rollup entry under /assets; the Vite dev
      // server needs the TypeScript source URL so the procedural preview runs.
      if (context.server) return html.replace('/assets/magic-tree-entry.js', '/src/magic-tree-entry.ts');
      return html;
    },
  }],
  build: {
    rollupOptions: {
      input: {
        app: resolve(__dirname, 'index.html'),
        magicTree: resolve(__dirname, 'src/magic-tree-entry.ts'),
      },
      output: {
        entryFileNames: (chunk) => chunk.name === 'magicTree' ? 'assets/magic-tree-entry.js' : 'assets/[name]-[hash].js',
      },
    },
  },
  server: {
    // Listen on all network interfaces (needed for phone / tunnel access)
    host: true,

    // Allow VS Code Dev Tunnels hostnames, e.g. https://xxxx-5173.asse.devtunnels.ms
    // Without this Vite rejects non-localhost hosts.
    allowedHosts: ['.devtunnels.ms'],

    proxy: {
      // Cinder AI. Pages run inside an iframe (about:srcdoc) and call
      // "/api/chat" on this same port. Forward to the Cinder proxy
      // (cinder-proxy, port 3001, started by `npm run dev`).
      '/api': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
      },

      // Forward to the codejourney dev server (port 5175). Its `base` is set
      // to this same path so asset URLs line up.
      '/codejourney-app': {
        target: 'http://127.0.0.1:5175',
        changeOrigin: true,
        ws: true,
      },
    },
  },
});
