import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { configDefaults } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // The app calls relative /api/...; the browser test points this at its own backend
    proxy: { '/api': process.env.API_PROXY ?? 'http://localhost:8080' },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './vitest.setup.mjs',
    // e2e/*.spec.ts are Playwright tests; exclude replaces the defaults, so they are spread in
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
})
