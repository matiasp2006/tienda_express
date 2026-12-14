import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// En desarrollo (npm run dev) las llamadas a /api se reenvían al API Gateway.
// En producción (Docker) lo hace nginx: ver nginx.conf.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': process.env.GATEWAY_URL || 'http://localhost:8000',
    },
  },
})
