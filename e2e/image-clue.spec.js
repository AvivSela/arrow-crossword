import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { SID, session, stubSolver } from './helpers/solver.js'

// 3 x 4, with a picture over (0,0)-(1,1): one answer leaves it sideways from (0,1), one downwards from (1,0).
const open = { role: 'open' }
const board = {
  id: 'b1',
  title: 'לוח',
  status: 'published',
  rows: 3,
  cols: 4,
  cells: Array.from({ length: 3 }, () => Array(4).fill(open)),
  images: [{ r: 0, c: 0, src: 'u/pic.webp' }],
  placements: [
    {
      id: 'p1',
      clueCellPos: { r: 0, c: 1 },
      path: [
        { r: 0, c: 2 },
        { r: 0, c: 3 },
      ],
      snapshot: { clue: 'מי בתמונה', answer: 'אב', length: 2 },
    },
    {
      id: 'p2',
      clueCellPos: { r: 1, c: 0 },
      path: [
        { r: 2, c: 0 },
        { r: 2, c: 1 },
      ],
      snapshot: { clue: 'איפה צולם', answer: 'גן', length: 2 },
    },
  ],
}

// A 1x1 PNG.
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
)

test.beforeEach(async ({ page }) => {
  await stubSolver(page)
  // Registered after the stubs, so these take priority.
  await page.route('**/rest/v1/boards*', (route) => route.fulfill({ json: board }))
  await page.route('**/storage/v1/object/public/board-images/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: PIXEL })
  )
  await page.route('**/rest/v1/rpc/get_session', (route) => route.fulfill({ json: [session] }))
  await page.goto(`/b/b1/s/${SID}`)
})

test('a picture covers four cells and each of its questions starts its own answer', async ({ page }) => {
  const picture = page.getByRole('img', { name: 'תמונת רמז' })
  await expect(picture).toBeVisible()
  const [box, cell] = await Promise.all([
    page.locator('.sv-picture').boundingBox(),
    page.locator('.sv-cell--answer').first().boundingBox(),
  ])
  expect(Math.abs(box.width - (2 * cell.width + 1))).toBeLessThanOrEqual(1)
  expect(Math.abs(box.height - (2 * cell.height + 1))).toBeLessThanOrEqual(1)
  // Logical column 0 is on the right.
  expect(box.x).toBeGreaterThan(cell.x)

  await page.getByRole('button', { name: 'איפה צולם' }).click()
  await expect(page.locator('.sv-cluebar-text')).toContainText('איפה צולם')
  await page.keyboard.type('גן')
  await page.getByRole('button', { name: 'מי בתמונה' }).click()
  await page.keyboard.type('אב')
  await expect(page.locator('.sv-letter')).toHaveCount(4)
})

test('axe: a board with a picture has no violations', async ({ page }) => {
  await expect(page.getByRole('img', { name: 'תמונת רמז' })).toBeVisible()
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
    .analyze()
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
})
