import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: { host: true },
  // Unit tests live next to the code; e2e/ is Playwright's.
  test: { include: ['src/**/*.test.js'] },
})
