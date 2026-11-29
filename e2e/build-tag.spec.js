import { test, expect } from '@playwright/test'
import { stubSupabase } from './helpers/auth.js'

for (const path of ['/', '/play', '/no-such-page']) {
  test(`shows the build tag on ${path}`, async ({ page }) => {
    await stubSupabase(page, { list: () => ({ body: [] }) })
    await page.goto(path)
    await expect(page.getByRole('complementary', { name: 'Build version' })).toHaveText('dev')
  })
}
