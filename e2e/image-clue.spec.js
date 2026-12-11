import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { CORS, fakeSignIn, stubSupabase, TEST_USER } from './helpers/auth.js'
import { SID, stubSessionServer } from './helpers/solver.js'

// 3 x 4, with a picture over (0,0)-(1,1): its answer leaves it sideways from (0,1).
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
  ],
}

// A 1x1 PNG.
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
)

test.describe('solving', () => {
  test.beforeEach(async ({ page }) => {
    // It keeps what is typed; a fixed session would clear the letters when it is read again.
    await stubSessionServer(page)
    // Registered after the stubs, so these take priority.
    await page.route('**/rest/v1/boards*', (route) => route.fulfill({ json: board }))
    await page.route('**/storage/v1/object/public/board-images/**', (route) =>
      route.fulfill({ contentType: 'image/png', body: PIXEL })
    )
    await page.goto(`/b/b1/s/${SID}`)
  })

  test('a picture covers four cells and all of it selects its answer', async ({ page }) => {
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

    // The far corner from the arrow.
    await page.locator('.sv-picture').click({ position: { x: box.width * 0.75, y: box.height * 0.75 } })
    await expect(page.locator('.sv-cluebar-text')).toContainText('מי בתמונה')
    await expect(page.getByRole('button', { name: 'מי בתמונה' })).toHaveAttribute('aria-current', 'true')
    await page.keyboard.type('אב')
    await expect(page.locator('.sv-letter')).toHaveCount(2)
  })

  test('axe: a board with a picture has no violations', async ({ page }) => {
    await expect(page.getByRole('img', { name: 'תמונת רמז' })).toBeVisible()
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
      .analyze()
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
  })
})

test('the editor draws a picture and keeps paths off it', async ({ page }) => {
  const draft = {
    ...board,
    owner_id: TEST_USER.id,
    status: 'draft',
    listed: false,
    placements: [{ clueCellPos: { r: 0, c: 1 }, path: [] }],
    updated_at: '2026-01-01T00:00:00Z',
  }
  await fakeSignIn(page)
  await stubSupabase(page, {
    list: (req) => ({ body: req.headers().accept?.includes('vnd.pgrst.object') ? draft : [draft] }),
    patch: () => ({ body: [{ updated_at: '2026-01-01T00:00:01Z' }] }),
    clues: { GET: () => ({ body: [] }) },
  })
  await page.goto('/author/b1')
  const cell = (r, c) => page.locator(`[data-cell="${r}-${c}"]`)
  for (const [r, c] of [
    [0, 0],
    [0, 1],
    [1, 0],
    [1, 1],
  ]) {
    await expect(cell(r, c)).toHaveCSS('background-image', /board-images\/u\/pic\.webp/)
  }

  // Draw out of the picture, then try to turn back into it.
  await cell(0, 1).click()
  await cell(0, 2).click()
  await cell(1, 2).click()
  await expect(cell(1, 2).locator('.au-order')).toHaveText('2')
  await cell(1, 1).click()
  await expect(cell(1, 1).locator('.au-order')).toHaveCount(0)

  // The picture is the clue: no text is drawn over it, and any of its cells selects its one answer.
  await cell(1, 0).click()
  await expect(cell(1, 0)).toHaveClass(/au-cell--picture-active/)
  await expect(page.locator('[data-cell] .au-clue')).toHaveCount(0)
  await expect(page.getByText('ההגדרה היא התמונה. הקלידו את התשובה.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'מחיקת הגדרה' })).toHaveCount(0)
})

test('the editor uploads a picture, describes it and removes it', async ({ page }) => {
  const empty = {
    ...board,
    owner_id: TEST_USER.id,
    status: 'draft',
    listed: false,
    images: [],
    placements: [],
    updated_at: '2026-01-01T00:00:00Z',
  }
  await fakeSignIn(page)
  const seen = await stubSupabase(page, {
    list: (req) => ({ body: req.headers().accept?.includes('vnd.pgrst.object') ? empty : [empty] }),
    patch: () => ({ body: [{ updated_at: '2026-01-01T00:00:01Z' }] }),
    clues: {
      GET: () => ({ body: [] }),
      POST: () => ({ status: 201, body: [{ id: 'c1', clue: 'תמונה', answer: 'א', length: 1, archived_at: null }] }),
    },
  })
  const uploads = []
  await page.route('**/storage/v1/object/board-images/**', (route) => {
    if (route.request().method() === 'POST') uploads.push(route.request().url())
    return route.fulfill({ json: { Key: 'k' }, headers: CORS })
  })
  await page.route('**/storage/v1/object/public/board-images/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: PIXEL })
  )
  const saved = () => seen.filter((r) => r.method === 'PATCH' && !r.table).at(-1)?.body.images
  await page.goto('/author/b1')
  await page.getByRole('button', { name: 'תמונות' }).click()

  const chooser = page.waitForEvent('filechooser')
  await page.locator('[data-cell="0-0"]').click()
  await (await chooser).setFiles({ name: 'photo.png', mimeType: 'image/png', buffer: PIXEL })

  await expect(page.locator('.au-cell--picture-active')).toHaveCount(4)
  expect(uploads).toHaveLength(1)
  expect(uploads[0]).toContain(`/board-images/${TEST_USER.id}/`)
  await page.getByLabel('תיאור התמונה (לא חובה)').fill('נוף')
  await expect
    .poll(saved)
    .toEqual([
      { r: 0, c: 0, src: expect.stringMatching(new RegExp(`^${TEST_USER.id}/[0-9a-f-]{36}\\.webp$`)), alt: 'נוף' },
    ])

  // A replacement keeps the place and drops the old description; Publish waits for it.
  let release
  const held = new Promise((resolve) => (release = resolve))
  await page.route('**/storage/v1/object/board-images/**', async (route) => {
    if (route.request().method() === 'POST') await held
    return route.fallback()
  })
  const again = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'החלפת התמונה' }).click()
  await (await again).setFiles({ name: 'other.png', mimeType: 'image/png', buffer: PIXEL })
  await expect(page.getByRole('status').filter({ hasText: 'התמונה עולה' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'פרסום' })).toBeDisabled()
  release()
  await expect.poll(() => saved()?.[0]).toEqual({ r: 0, c: 0, src: expect.any(String) })
  expect(uploads).toHaveLength(2)

  // The picture came with its clue: draw its path from beside any of its cells.
  const clues = () => seen.filter((r) => r.method === 'PATCH' && !r.table).at(-1)?.body.placements
  const cell = (r, c) => page.locator(`[data-cell="${r}-${c}"]`)
  await cell(2, 1).click()
  await expect.poll(clues).toEqual([{ clueCellPos: { r: 1, c: 1 }, path: [{ r: 2, c: 1 }] }])
  // Only the answer is typed; it goes to the bank with the picture's fixed text.
  await expect(page.getByLabel('הגדרה', { exact: true })).toHaveCount(0)
  await page.getByLabel('תשובה', { exact: true }).fill('א')
  await page.getByLabel('תשובה', { exact: true }).press('Enter')
  await expect.poll(() => clues()?.[0].clueId).toBe('c1')
  expect(seen.find((r) => r.method === 'POST' && r.table === 'clue_bank').body).toMatchObject([{ clue: 'תמונה' }])

  // Move it by button, then drag it back by another of its cells. A path left behind is cleared.
  await page.getByRole('button', { name: 'שמאלה' }).click()
  await expect.poll(() => saved()?.[0]).toMatchObject({ r: 0, c: 1 })
  await expect.poll(() => clues()?.[0]).toMatchObject({ clueCellPos: { r: 1, c: 2 }, path: [] })
  await cell(1, 2).dragTo(cell(1, 1))
  await expect.poll(() => saved()?.[0]).toMatchObject({ r: 0, c: 0 })
  await expect.poll(() => clues()?.[0]).toMatchObject({ clueCellPos: { r: 1, c: 1 }, path: [] })

  await page.getByRole('button', { name: 'הסרת התמונה' }).click()
  await expect(page.locator('[data-cell="1-1"]')).toBeFocused()
  await expect(page.locator('.au-cell--picture')).toHaveCount(0)
  await expect.poll(saved).toEqual([])
  await expect.poll(clues).toEqual([])
})
