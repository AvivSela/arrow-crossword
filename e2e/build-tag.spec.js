import { test, expect } from '@playwright/test'
import { stubSupabase } from './helpers/auth.js'

test('shows the build tag', async ({ page }) => {
  await stubSupabase(page, { list: () => ({ body: [] }) })
  await page.goto('/')
  await expect(page.getByRole('complementary', { name: 'Build version' })).toHaveText('dev')
})
