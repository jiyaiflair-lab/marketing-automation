import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

const proxyConfig = {
  '/api/auth': {
    target: 'http://127.0.0.1:8000',
    changeOrigin: true,
  },
  '/api/users': {
    target: 'http://127.0.0.1:8000',
    changeOrigin: true,
  },
  '/api/approvals': {
    target: 'http://127.0.0.1:8000',
    changeOrigin: true,
  },
  '/api/audit-log': {
    target: 'http://127.0.0.1:8000',
    changeOrigin: true,
  },
  '/api/google-calendar': {
    target: 'http://127.0.0.1:8000',
    changeOrigin: true,
  },
  '/api/linkedin': {
    target: 'http://127.0.0.1:8000',
    changeOrigin: true,
  },
  '/api/gmail': {
    target: 'http://127.0.0.1:8000',
    changeOrigin: true,
  },
  '/api/ideation': {
    target: 'http://127.0.0.1:8000',
    changeOrigin: true,
  },
  '/api/campaigns': {
    target: 'http://127.0.0.1:8000',
    changeOrigin: true,
  },
  '/api/content': {
    target: 'http://127.0.0.1:8000',
    changeOrigin: true,
  },
  '/api/media': {
    target: 'http://127.0.0.1:8000',
    changeOrigin: true,
  },
  '/api/notifications': {
    target: 'http://127.0.0.1:8000',
    changeOrigin: true,
  },
  '/api/health': {
    target: 'http://127.0.0.1:8000',
    changeOrigin: true,
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: proxyConfig,
  },
  preview: {
    proxy: proxyConfig,
  },
})
