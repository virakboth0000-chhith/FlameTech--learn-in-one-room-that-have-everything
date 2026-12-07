import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  base: '/codejourney-app/',
  server: {
    host: '127.0.0.1',
    port: 5175,
    // Vite's HMR client needs to know it's being reached through a proxy
    // on port 5173, not accessed directly on 5175.
    hmr: {
      protocol: 'ws',
      host: '127.0.0.1',
      clientPort: 5173,
      path: '/codejourney-app',
    },
  },
})
