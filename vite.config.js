import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

const n8nProxyConfig = {
  '/api/n8n': {
    target: 'http://localhost:5678',
    changeOrigin: true,
    rewrite: (path) => path.replace(/^\/api\/n8n/, ''),
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: n8nProxyConfig,
  },
  preview: {
    proxy: n8nProxyConfig,
  },
})
