/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  base: '/bike-trainer/',
  plugins: [react()],
  // three.js is its own lazy chunk (about 550 kB); the first load stays small.
  build: { chunkSizeWarningLimit: 650 },
  test: {
    environment: 'jsdom',
    setupFiles: ['src/test-setup.ts'],
  },
})
