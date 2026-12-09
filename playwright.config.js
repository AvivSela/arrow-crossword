import { defineConfig } from '@playwright/test'
import { SUPABASE_URL, SUPABASE_ANON_KEY, PORT } from './e2e/env.js'

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: !!process.env.CI,
  // Spreads the tests of one file over the workers, so a long file doesn't hold up the
  // run, and lets CI's --shard split by test rather than by file.
  fullyParallel: true,
  use: { baseURL: `http://localhost:${PORT}` },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: {
    command: `npm run dev -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    // Process env wins over .env in Vite, so the app never sees real credentials.
    env: { VITE_SUPABASE_URL: SUPABASE_URL, VITE_SUPABASE_ANON_KEY: SUPABASE_ANON_KEY },
  },
})
