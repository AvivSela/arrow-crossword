// The board editor: both languages with axe at 320px, keyboard editing and focus, cell size on large boards,
// and what happens to unsaved edits on leaving, restoring and publishing.

import { test, expect } from '@playwright/test'
import { fakeSignIn, stubSupabase, TEST_USER } from './helpers/auth.js'
import { expectAccessible, setLang } from './helpers/a11y.js'

const open = { role: 'open' }
const grid = (rows, cols) => Array.from({ length: rows }, () => Array.from({ length: cols }, () => open))
const run = (r, from, n) => Array.from({ length: n }, (_, i) => ({ r, c: from + i }))
const board = (rows, cols, placements = [], over = {}) => ({
  id: 'b1',
  owner_id: TEST_USER.id,
  title: 'לוח',
  status: 'draft',
  listed: false,
  rows,
  cols,
  cells: grid(rows, cols),
  placements,
  updated_at: '2026-01-01T00:00:00Z',
  ...over,
})
const clue = { id: 'c9', clue: 'כוכב יום', answer: 'שמש', length: 3, archived_at: null }
// One linked clue, one without text, and two clues sharing a cell.
const sample = board(4, 4, [
  { clueCellPos: { r: 0, c: 0 }, path: run(0, 1, 3), clueId: 'c9' },
  { clueCellPos: { r: 1, c: 0 }, path: run(1, 1, 2) },
  { clueCellPos: { r: 2, c: 0 }, path: run(2, 1, 3) },
  { clueCellPos: { r: 2, c: 0 }, path: [] },
])

// Opens the editor on `row`; returns the board patches sent so far.
async function edit(page, row, { patch } = {}) {
  await fakeSignIn(page)
  let version = 0
  const seen = await stubSupabase(page, {
    // The editor reads one board object; My boards reads a list.
    list: (req) => ({ body: req.headers().accept?.includes('vnd.pgrst.object') ? row : [row] }),
    patch: patch ?? (() => ({ body: [{ updated_at: `2026-01-01T00:00:0${++version}Z` }] })),
    clues: { GET: () => ({ body: [clue] }) },
  })
  await page.goto('/author/b1')
  await expect(page.getByRole('grid')).toBeVisible()
  return () => seen.filter((r) => r.method === 'PATCH' && !r.table)
}
const cell = (page, r, c) => page.locator(`[data-cell="${r}-${c}"]`)

for (const lang of ['he', 'en']) {
  const text = (he, en) => (lang === 'he' ? he : en)

  test.describe(lang, () => {
    test.beforeEach(({ page }) => setLang(page, lang))

    test('draft: frame, selected clue with the bank picker, publish confirmation', async ({ page }) => {
      await edit(page, board(1, 4, [{ clueCellPos: { r: 0, c: 0 }, path: run(0, 1, 3), clueId: 'c9' }]))
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text('עריכת לוח', 'Board editor'))
      await expect(page.getByRole('banner')).toHaveCSS('position', 'static')
      await expect(page.getByRole('contentinfo')).toBeAttached()
      await expect(page.locator('.au-grid')).toHaveCSS('direction', 'rtl')
      await expect(page.getByRole('status').first()).toHaveText(text('נשמר', 'Saved'))
      await page.getByRole('button', { name: new RegExp(text('^הגדרה 1 מתוך 1', '^Clue 1 of 1')) }).click()
      await page.getByText(text('בחירה מההגדרות שלי', 'Pick from my clues')).click()
      await expectAccessible(page)

      const publish = page.getByRole('button', { name: text('פרסום', 'Publish'), exact: true })
      await publish.click()
      const cancel = page.getByRole('button', { name: text('ביטול', 'Cancel') })
      await expect(cancel).toBeFocused()
      await expectAccessible(page)
      await cancel.click()
      await expect(publish).toBeFocused()
    })

    test('draft with errors, pending and shared clue cells', async ({ page }) => {
      await edit(page, sample)
      await page.getByRole('button', { name: new RegExp(text('^הגדרה 1 מתוך 2', '^Clue 1 of 2')) }).click()
      await expect(page.locator('.au-issues--error')).toHaveAttribute('lang', 'en')
      await expectAccessible(page)
      await page.getByRole('button', { name: text('משבצות (חסומה / פתוחה)', 'Cells (block / open)') }).click()
      await cell(page, 3, 3).click()
      await expect(cell(page, 3, 3)).toHaveAccessibleName(text('חסומה', 'block'))
      await expectAccessible(page)
    })

    test('save conflict warning sits above the grid', async ({ page }) => {
      await edit(page, sample, { patch: () => ({ body: [] }) })
      await page.getByLabel(text('כותרת', 'title'), { exact: true }).fill('חדש')
      const warning = page.getByRole('alert')
      await expect(warning).toContainText(text('הלוח השתנה ממקום אחר', 'This board changed elsewhere'))
      const above = (await warning.boundingBox()).y < (await page.getByRole('grid').boundingBox()).y
      expect(above).toBe(true)
      await expectAccessible(page)
    })

    test('published board: read-only banner with the stale clue', async ({ page }) => {
      const snapshot = { clue: 'כוכב החמה', answer: 'שמש', length: 3 }
      const placed = [{ id: 'p1', clueCellPos: { r: 0, c: 0 }, path: run(0, 1, 3), clueId: 'c9', snapshot }]
      const patches = await edit(page, board(1, 4, placed, { status: 'published' }))
      await expect(page.getByRole('button', { name: text('רענון נוסח ההגדרה', 'Refresh clue text') })).toBeVisible()
      await cell(page, 0, 0).focus()
      await page.keyboard.press('ArrowLeft')
      await expect(cell(page, 0, 1)).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(page.locator('fieldset')).toHaveCount(0)
      expect(patches()).toHaveLength(0)
      await expectAccessible(page)
    })
  })
}

test.describe('keyboard', () => {
  test.beforeEach(({ page }) => setLang(page, 'en'))

  test('the grid is one tab stop; arrows and Enter add a clue, draw its path and block a cell', async ({ page }) => {
    const patches = await edit(page, board(2, 3))
    await page.getByRole('button', { name: 'Clues & paths' }).focus()
    await page.keyboard.press('Tab')
    await expect(cell(page, 0, 0)).toBeFocused()

    await page.keyboard.press('Enter') // a new clue in the rightmost cell
    await page.keyboard.press('ArrowLeft') // right-to-left: left is the next column
    await expect(cell(page, 0, 1)).toBeFocused()
    await page.keyboard.press('Space')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('Enter')
    await expect(cell(page, 0, 2)).toBeFocused() // focus survives the cell changing kind
    await expect(cell(page, 0, 2)).toHaveAccessibleName(/step 2 of the selected path/)
    await expect
      .poll(() => patches().at(-1)?.body.placements)
      .toEqual([{ clueCellPos: { r: 0, c: 0 }, path: run(0, 1, 2) }])
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowDown')
    await expect(cell(page, 1, 1)).toBeFocused()
    await page.keyboard.press('End')
    await expect(cell(page, 1, 2)).toBeFocused()
    await page.keyboard.press('Home')
    await expect(cell(page, 1, 0)).toBeFocused()

    // Leaving the grid takes one Tab, and coming back returns to the same cell.
    await page.keyboard.press('Tab')
    await expect(page.getByLabel('id', { exact: true })).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(cell(page, 1, 0)).toBeFocused()

    await page.getByRole('button', { name: 'Cells (block / open)' }).click()
    await cell(page, 1, 0).focus()
    await page.keyboard.press('Enter')
    await expect.poll(() => patches().at(-1)?.body.cells[1][0]).toEqual({ role: 'block' })
  })

  test('Enter on a shared clue cell switches between its two clues', async ({ page }) => {
    await edit(page, sample)
    await cell(page, 2, 0).focus()
    const legend = page.locator('legend')
    await page.keyboard.press('Enter')
    await expect(legend).toContainText('Clue p3')
    await page.keyboard.press('Enter')
    await expect(legend).toContainText('Clue p4')
  })
})

test.describe('focus', () => {
  test.beforeEach(({ page }) => setLang(page, 'en'))

  test('the focus ring is drawn above a selected or unfinished clue', async ({ page }) => {
    await edit(page, sample)
    await cell(page, 0, 0).focus()
    await page.keyboard.press('ArrowDown') // the clue that still needs its text
    await page.keyboard.press('Enter')
    const ring = await cell(page, 1, 0).evaluate((el) => {
      // eslint-disable-next-line no-undef -- the callback runs in the browser
      const s = getComputedStyle(el, '::after')
      return [s.borderTopStyle, s.borderTopWidth, s.zIndex]
    })
    expect(ring).toEqual(['solid', '3px', '2'])
  })

  test('the selected clue is announced when Enter switches inside a shared cell', async ({ page }) => {
    await edit(page, sample)
    await cell(page, 2, 0).focus()
    const live = page.locator('[aria-live="polite"]')
    await page.keyboard.press('Enter')
    await expect(live).toHaveText('Clue 1 of 2 selected')
    await page.keyboard.press('Enter')
    await expect(live).toHaveText('Clue 2 of 2 selected')
  })

  for (const button of ['Done', 'Delete clue']) {
    test(`"${button}" hands focus back to the clue's cell`, async ({ page }) => {
      await edit(page, sample)
      await cell(page, 1, 0).focus()
      await page.keyboard.press('Enter')
      await page.getByRole('button', { name: button }).press('Enter')
      await expect(page.locator('fieldset')).toHaveCount(0)
      await expect(cell(page, 1, 0)).toBeFocused()
    })
  }
})

test.describe('large boards', () => {
  const big = board(21, 21)

  test('on a phone cells stay 32px and the grid scrolls in its own box, opening on column 0', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 })
    await edit(page, big)
    expect((await cell(page, 0, 0).boundingBox()).width).toBeGreaterThanOrEqual(32)
    await expect(cell(page, 0, 0)).toBeInViewport()
    await expect(cell(page, 0, 20)).not.toBeInViewport()
    await cell(page, 0, 0).focus()
    await page.keyboard.press('End')
    await expect(cell(page, 0, 20)).toBeInViewport()
    // eslint-disable-next-line no-undef -- the callback runs in the browser
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  })

  test('on a desktop a 21-column board fits without scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await edit(page, big)
    const hidden = await page.locator('.au-gridscroll').evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(hidden).toBeLessThanOrEqual(0)
    expect((await cell(page, 0, 0).boundingBox()).width).toBeGreaterThanOrEqual(32)
  })
})

test.describe('saving, restoring and publishing', () => {
  test.beforeEach(({ page }) => setLang(page, 'en'))
  const title = (page) => page.getByLabel('title', { exact: true })
  const myBoards = (page) => page.getByRole('link', { name: '← My boards' })
  const restoreButton = (page) => page.getByRole('button', { name: 'Restore them' })
  const linked = [{ clueCellPos: { r: 0, c: 0 }, path: run(0, 1, 3), clueId: 'c9' }]

  test('leaving before the autosave delay sends the edit at once', async ({ page }) => {
    const patches = await edit(page, board(1, 4))
    await title(page).fill('שינוי')
    expect(patches()).toHaveLength(0)
    await myBoards(page).click()
    await expect.poll(() => patches().map((p) => p.body.title)).toEqual(['שינוי'])
    await page.goBack()
    await expect(page.getByRole('grid')).toBeVisible()
    await expect(restoreButton(page)).toHaveCount(0)
  })

  test('clue text the row cannot hold is still offered after leaving', async ({ page }) => {
    await edit(page, board(1, 4, [{ clueCellPos: { r: 0, c: 0 }, path: run(0, 1, 3) }]))
    await page.getByRole('button', { name: /^Clue 1 of 1/ }).click()
    await page.getByPlaceholder('clue', { exact: true }).fill('כוכב יום')
    await myBoards(page).click()
    await expect(page).toHaveURL(/\/author$/)
    await page.goBack()
    await restoreButton(page).click()
    await page.getByRole('button', { name: /^Clue 1 of 1: כוכב יום/ }).click()
    await expect(page.getByPlaceholder('clue', { exact: true })).toHaveValue('כוכב יום')
  })

  test('leaving while offline tries once, stops, and offers the edit on return', async ({ page }) => {
    await edit(page, board(1, 4))
    let attempts = 0
    await page.route('**/rest/v1/boards*', (route) => {
      if (route.request().method() !== 'PATCH') return route.fallback()
      attempts += 1
      return route.abort()
    })
    await title(page).fill('שינוי')
    await myBoards(page).click()
    await expect.poll(() => attempts).toBe(1)
    await page.waitForTimeout(2500) // longer than the first retry delay
    expect(attempts).toBe(1)
    await page.goBack()
    await restoreButton(page).click()
    await expect(title(page)).toHaveValue('שינוי')
  })

  test('restoring edits made on an older save reports a conflict instead of overwriting', async ({ page }) => {
    const old = '2025-01-01T00:00:00Z'
    const stale = { id: 'b1', title: 'ישן', rows: 1, cols: 4, cells: grid(1, 4), placements: [] }
    await page.addInitScript(
      (value) => localStorage.setItem('author:draft:b1', value),
      JSON.stringify({ draft: stale, dirty: true, base: old })
    )
    const patches = await edit(page, board(1, 4), { patch: () => ({ body: [] }) })
    await restoreButton(page).click()
    await expect(page.getByRole('alert')).toContainText('This board changed elsewhere')
    expect(new URL(patches()[0].url).searchParams.get('updated_at')).toBe(`eq.${old}`)
  })

  test('a failed Overwrite is explained inside the conflict warning', async ({ page }) => {
    await edit(page, board(1, 4), { patch: () => ({ body: [] }) })
    await title(page).fill('שינוי')
    await expect(page.getByRole('alert')).toContainText('This board changed elsewhere')
    await page.route('**/rest/v1/boards*select=updated_at*', (route) => {
      if (route.request().method() !== 'GET') return route.fallback()
      // A 400, not a dropped request: supabase-js quietly retries those for several seconds.
      return route.fulfill({
        status: 400,
        headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
        body: '{"message":"stubbed failure"}',
      })
    })
    await page.getByRole('button', { name: 'Overwrite' }).click()
    await expect(page.getByRole('alert')).toContainText('Could not re-read the board')
  })

  test('a draft broken while the publish confirmation is open cannot be published', async ({ page }) => {
    await edit(page, board(1, 4, linked))
    await page.getByRole('button', { name: 'Publish', exact: true }).click()
    const confirm = page.getByRole('button', { name: 'Publish', exact: true })
    await expect(confirm).toBeEnabled()
    await page.getByRole('button', { name: /^Clue 1 of 1/ }).click()
    await page.getByRole('button', { name: 'Clear path' }).click()
    await expect(confirm).toBeDisabled()
    await expect(page.getByText(/Fix the \d+ validation errors? above/)).toBeVisible()
  })
})
