import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: { host: true },
  test: {
    // Unit tests live next to the code; e2e/ is Playwright's.
    include: ['src/**/*.test.js'],
    coverage: {
      provider: 'v8',
      // The pure modules only; UI is covered by e2e. Floors are the reached numbers rounded down (see docs/quality-baseline.md).
      include: ['src/validateBoard.js', 'src/boardRender.js', 'src/boardDrafts.js', 'src/boardSql.js'],
      reporter: ['text'],
      thresholds: { statements: 93, branches: 85, functions: 100, lines: 93 },
    },
  },
})
