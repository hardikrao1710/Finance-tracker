import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
  server: {
    proxy: {
      '/api': 'http://localhost:5001',
      '/chat': 'http://localhost:5001',
      '/update-category': 'http://localhost:5001',
      '/upload-statement': 'http://localhost:5001',
      '/parse-screenshot': 'http://localhost:5001',
      '/confirm-screenshot-import': 'http://localhost:5001',
      '/accounts-config': 'http://localhost:5001',
      '/find-transfer-matches': 'http://localhost:5001',
      '/link-transfers': 'http://localhost:5001',
    },
  },
})
