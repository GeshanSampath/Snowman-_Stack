/* global process */
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// The game calls /api/...; forward that to the backend, so only one address has to be shared
const proxy = {
  '/api': {
    target: 'http://127.0.0.1:3000',
    changeOrigin: true,
    rewrite: (path) => path.replace(/^\/api/, ''),
  },
}

// Render passes the backend's address to the build (see render.yaml)
if (process.env.RENDER && !process.env.VITE_API_HOST) {
  throw new Error('VITE_API_HOST is not set, so the game could not reach its backend')
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(),tailwindcss()],
  server: { proxy },
  // Used by share-site.ps1
  preview: { proxy, allowedHosts: ['.trycloudflare.com'] },
})
