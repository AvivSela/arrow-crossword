import { defineConfig } from '@playwright/test'
import { SUPABASE_URL, SUPABASE_ANON_KEY, PORT } from './e2e/env.js'

// Only CI runs the full suite: a Claude Code session has to name what it runs.
const args = process.argv.slice(2)
const narrowed = args.some((arg) => /\.spec\.js(:\d+)*$|^(-g|--grep|--last-failed|--list)/.test(arg))
if (process.env.CLAUDECODE && !process.env.CI && args[0] === 'test' && !narrowed) {
  throw new Error(
    'The full e2e suite runs only in CI. Run the specs for your change: npx playwright test e2e/<file>.spec.js'
  )
}

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: !!process.env.CI,
  // Spreads the tests of one file over the workers, so a long file doesn't hold up the
  // run, and lets CI's --shard split by test rather than by file.
  fullyParallel: true,
  // Locally, 75% of the cores (Playwright's default is 50%): 200 s -> 175 s on 6 cores. All cores
  // is another 7% faster but crowds the machine. CI keeps the default.
  workers: process.env.CI ? undefined : '75%',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: {
    command: `npm run dev -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    // Process env wins over .env in Vite, so the app never sees real credentials.
    env: { VITE_SUPABASE_URL: SUPABASE_URL, VITE_SUPABASE_ANON_KEY: SUPABASE_ANON_KEY },
  },
})
