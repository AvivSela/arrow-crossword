import { test, expect } from '@playwright/test'
import { stubSupabase } from './helpers/auth.js'
import { SID, stubSolver } from './helpers/solver.js'

test('shows the build tag', async ({ page }) => {
  await stubSupabase(page, { list: () => ({ body: [] }) })
  await page.goto('/')
  await expect(page.getByRole('complementary', { name: 'Build version' })).toHaveText('dev')
})

test('the build tag adds no scroll to a page that fits the screen', async ({ page }) => {
  await stubSupabase(page)
  await page.setViewportSize({ width: 1280, height: 1200 })
  await page.goto('/no-such-page')
  await expect(page.getByRole('contentinfo')).toBeVisible()
  await expect(page.getByRole('complementary', { name: 'Build version' })).toBeInViewport({ ratio: 1 })
  // eslint-disable-next-line no-undef -- runs in the browser
  expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0)
})

for (const width of [320, 390]) {
  test(`the build tag does not cover the board at ${width}px`, async ({ page }) => {
    await stubSolver(page, { size: { rows: 20, cols: 15 } })
    await page.setViewportSize({ width, height: 664 })
    await page.goto(`/b/b1/s#${SID}`)
    await expect(page.locator('.sv-grid')).toBeVisible()
    const tag = page.getByRole('complementary', { name: 'Build version' })
    // In the flow and below the board: no scroll position can put one over the other.
    await expect(tag).toHaveCSS('position', 'relative')
    const board = await page.locator('.sv-frame').boundingBox()
    expect((await tag.boundingBox()).y).toBeGreaterThanOrEqual(board.y + board.height)
  })
}
