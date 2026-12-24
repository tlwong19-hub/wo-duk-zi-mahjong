import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Relative base ('./') works across Android appassets.local, iOS custom scheme,
// local static folders, and GitHub Pages subpaths.
export default defineConfig({
  base: './',
  plugins: [react()],
  worker: {
    format: 'es',
  },
  server: {
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
})
