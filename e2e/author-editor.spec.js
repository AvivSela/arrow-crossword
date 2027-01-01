// The board editor: both languages with axe at 320px, keyboard editing and focus, cell size on large boards,
// and what happens to unsaved edits on leaving, restoring and publishing.

import { test, expect } from '@playwright/test'
import { authorizeUrl, CORS, gate, fakeSignIn, stubSupabase, leaveIsGuarded, TEST_USER } from './helpers/auth.js'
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
async function edit(page, row, { patch, list, clues = [clue] } = {}) {
  await fakeSignIn(page)
  let version = 0
  const seen = await stubSupabase(page, {
    // The editor reads one board object; My boards reads a list.
    list: list ?? ((req) => ({ body: req.headers().accept?.includes('vnd.pgrst.object') ? row : [row] })),
    patch: patch ?? (() => ({ body: [{ updated_at: `2026-01-01T00:00:0${++version}Z` }] })),
    clues: { GET: () => ({ body: clues }) },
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

    test('shrinking the grid asks first when it would delete clues', async ({ page }) => {
      const patches = await edit(page, sample)
      const rows = page.getByLabel(text('שורות', 'rows'), { exact: true })
      const message = text(
        'הקטנת הלוח תמחק הגדרות (2). להמשיך?',
        'Making the board smaller will delete clues (2). Continue?'
      )
      const clues = page.getByRole('button', { name: new RegExp(text('^הגדרה \\d+ מתוך', '^Clue \\d+ of')) })
      const before = await clues.count()

      let seen = ''
      page.once('dialog', (d) => {
        seen = d.message()
        return d.dismiss()
      })
      await rows.fill('2')
      await rows.press('Enter')
      await expect.poll(() => seen).toBe(message)
      await expect(rows).toHaveValue('4')
      await expect(clues).toHaveCount(before)
      await page.waitForTimeout(2000)
      expect(patches()).toHaveLength(0)

      page.once('dialog', (d) => d.accept())
      await rows.fill('2')
      await rows.press('Enter')
      await expect(rows).toHaveValue('2')
      await expect(clues).toHaveCount(before - 2)
    })

    test('the grid stays still when the messages above it change, at 320px', async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 700 })
      await edit(page, board(3, 4, [{ clueCellPos: { r: 0, c: 0 }, path: run(0, 1, 2), clueId: 'c9' }]), {
        patch: () => ({ status: 400, body: { code: '23514', message: 'title check' } }),
      })
      // From the top of the document, so scrolling to a cell doesn't count as moving.
      const top = () =>
        page.getByRole('grid').evaluate((el) => el.getBoundingClientRect().top + el.ownerDocument.defaultView.scrollY)
      const start = await top()
      await cell(page, 0, 0).click() // the hint for a selected clue
      expect(await top()).toBe(start)
      await cell(page, 1, 2).click() // the path cannot turn here
      await expect(page.locator('.au-toast__box--note')).toBeVisible()
      expect(await top()).toBe(start)
      await page.getByRole('button', { name: text('משבצות (חסומה / פתוחה)', 'Cells (block / open)') }).click()
      expect(await top()).toBe(start)
      await cell(page, 2, 3).click()
      await expect(page.locator('.au-savestate')).toContainText(text('השמירה נדחתה', 'Save rejected'))
      expect(await top()).toBe(start)
    })

    for (const width of [360, 393]) {
      test(`the hint leaves the grid close under it, at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 659 })
        await edit(page, board(3, 4, [{ clueCellPos: { r: 0, c: 0 }, path: run(0, 1, 2), clueId: 'c9' }]))
        const grid = page.getByRole('grid')
        // From the hint to the grid: rows above the hint may come and go.
        const gap = async () => (await grid.boundingBox()).y - (await page.locator('.au-modehint').boundingBox()).y
        const start = await gap()
        expect(start).toBeLessThanOrEqual(80)
        await cell(page, 0, 0).click() // the hint for a selected clue
        expect(await gap()).toBe(start)
        await cell(page, 1, 2).click() // the path cannot turn here
        await expect(page.locator('.au-toast__box--note')).toBeVisible()
        expect(await gap()).toBe(start)
        await page.getByRole('button', { name: text('משבצות (חסומה / פתוחה)', 'Cells (block / open)') }).click()
        expect(await gap()).toBe(start)

        const summary = page.locator('summary', { hasText: text('איך מציירים מסלול', 'How to draw a path') })
        const step = page.getByText(text('אפשר לגרור הגדרה', 'Drag a clue to move it.'))
        await expect(step).toBeHidden()
        expect((await summary.boundingBox()).height).toBeGreaterThanOrEqual(44)
        await summary.click()
        await expect(step).toBeVisible()
        expect(await gap()).toBe(start)
      })
    }

    test('the back link is a 44px tap target', async ({ page }) => {
      await edit(page, sample)
      const back = page.getByRole('main').getByRole('link', { name: text('הלוחות שלי', 'My boards') })
      expect((await back.boundingBox()).height).toBeGreaterThanOrEqual(44)
    })

    test('a resize that deletes nothing does not ask', async ({ page }) => {
      await edit(page, sample)
      let asked = false
      page.on('dialog', (d) => {
        asked = true
        return d.dismiss()
      })
      const rows = page.getByLabel(text('שורות', 'rows'), { exact: true })
      await rows.fill('6')
      await rows.press('Enter')
      await expect(rows).toHaveValue('6')
      expect(asked).toBe(false)
    })

    test('draft: frame, selected clue with the bank picker, publish confirmation', async ({ page }) => {
      await edit(page, board(1, 4, [{ clueCellPos: { r: 0, c: 0 }, path: run(0, 1, 3), clueId: 'c9' }]))
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text('עריכת לוח', 'Board editor'))
      await expect(page.getByRole('banner')).toHaveCSS('position', 'static')
      await expect(page.getByRole('contentinfo')).toBeAttached()
      await expect(page.locator('.au-grid')).toHaveCSS('direction', 'rtl')
      await expect(page.getByRole('status').first()).toHaveText(text('נשמר', 'Saved'))
      await expect(page.getByRole('button', { name: /SQL/ })).toHaveCount(0)
      await expect(page.locator('.au-sql')).toHaveCount(0)
      await page.getByRole('button', { name: new RegExp(text('^הגדרה 1 מתוך 1', '^Clue 1 of 1')) }).click()
      await expectAccessible(page)

      const publish = page.getByRole('button', { name: text('פרסום', 'Publish'), exact: true })
      await publish.click()
      await expect(
        page.getByText(text('כדי לשנות אותן בהמשך עורכים עותק.', 'to change them later you edit a copy.'))
      ).toBeVisible()
      const cancel = page.getByRole('button', { name: text('ביטול', 'Cancel') })
      await expect(cancel).toBeFocused()
      await expectAccessible(page)
      await cancel.click()
      await expect(publish).toBeFocused()
    })

    test('draft with errors, pending and shared clue cells', async ({ page }) => {
      await edit(page, sample)
      await page.getByRole('button', { name: new RegExp(text('^הגדרה 1 מתוך 2', '^Clue 1 of 2')) }).click()
      await expect(page.locator('.au-issues--error')).not.toHaveAttribute('lang')
      await expectAccessible(page)
      await page.getByRole('button', { name: text('משבצות (חסומה / פתוחה)', 'Cells (block / open)') }).click()
      await cell(page, 3, 3).click()
      await expect(cell(page, 3, 3)).toHaveAccessibleName(text('חסומה', 'block'))
      await expectAccessible(page)
    })

    test('validation errors are plain words with the clue named, and each one selects its clue', async ({ page }) => {
      const broken = board(3, 4, [
        { clueCellPos: { r: 0, c: 0 }, path: run(0, 1, 2), clueId: 'c9' },
        { clueCellPos: { r: 1, c: 0 }, path: [] },
      ])
      await edit(page, broken)
      const list = page.locator('.au-issues--error')
      await expect(list).toContainText(
        text('בתשובה יש 3 אותיות, אבל הנתיב כולל 2 משבצות.', 'The answer has 3 letters, but the path has 2 cells.')
      )
      await expect(list).toContainText(text('לא סומן נתיב לתשובה', 'No path is drawn for the answer'))
      const shown = await list.innerText()
      expect(shown).not.toMatch(/\[[a-z-]+\]/) // no rule code
      expect(shown).not.toMatch(/\bp\d+\b/) // no placement id
      await expect(page.locator('fieldset')).toHaveCount(0)
      await list.getByRole('button').first().click()
      await expect(page.locator('fieldset')).toBeVisible()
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
      const patches = await edit(page, board(1, 4, placed, { status: 'published', owner_id: TEST_USER.id }))
      await expect(page.getByRole('button', { name: text('עריכת עותק', 'Edit a copy'), exact: true })).toBeVisible()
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
    // Past the three zoom buttons.
    for (let i = 0; i < 4; i++) await page.keyboard.press('Tab')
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
    await expect(page.locator('summary', { hasText: 'How to draw a path' })).toBeFocused()
    // Then the clue form, before the board's own fields.
    await page.keyboard.press('Tab')
    await expect(page.locator('fieldset :focus')).toHaveCount(1)
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Shift+Tab')
    await expect(cell(page, 1, 0)).toBeFocused()

    await page.getByRole('button', { name: 'Cells (block / open)' }).click()
    await cell(page, 1, 0).focus()
    await page.keyboard.press('Enter')
    await expect.poll(() => patches().at(-1)?.body.cells[1][0]).toEqual({ role: 'block' })
  })

  test('a path turns only after its first cell: a later turn is ignored with a message', async ({ page }) => {
    await edit(page, board(3, 4, [{ clueCellPos: { r: 0, c: 0 }, path: run(0, 1, 2), clueId: 'c9' }]))
    await cell(page, 0, 0).click()
    await expect(cell(page, 0, 3)).toHaveAttribute('class', /au-cell--next/)
    await expect(cell(page, 1, 2)).not.toHaveAttribute('class', /au-cell--next/) // it would turn late
    await cell(page, 1, 2).click()
    await expect(page.locator('.au-toast__box--note')).toContainText('only after its first cell')
    await expect(cell(page, 1, 2)).not.toHaveAccessibleName(/step 3/)
    await cell(page, 0, 3).click() // straight on is still accepted
    await expect(cell(page, 0, 3)).toHaveAccessibleName(/step 3 of the selected path/)
  })

  test('on a phone the refused turn is said in view, and taps reach the cells under it', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 659 })
    await edit(page, board(14, 6, [{ clueCellPos: { r: 0, c: 0 }, path: run(0, 1, 2), clueId: 'c9' }]))
    await cell(page, 0, 0).click()
    const grid = page.getByRole('grid')
    await grid.evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }))
    const top = () => grid.evaluate((el) => el.getBoundingClientRect().top)
    const start = await top()
    await cell(page, 1, 2).click() // the path cannot turn here
    const note = page.locator('.au-toast__box--note')
    await expect(note).toContainText('only after its first cell')
    await expect(note).toBeInViewport({ ratio: 1 })
    expect(await top()).toBe(start)

    // The bottom row in view, under the message: tapping the message reaches it.
    const box = await note.boundingBox()
    const under = await grid.evaluate(
      (el, [x, y]) => el.ownerDocument.elementFromPoint(x, y)?.closest('[data-cell]') !== null,
      [box.x + box.width / 2, box.y + box.height / 2]
    )
    expect(under).toBe(true)

    // Another clue dismisses it for good.
    await cell(page, 3, 3).click()
    await expect(note).toHaveCount(0)
    await cell(page, 0, 0).click()
    await expect(cell(page, 0, 3)).toHaveAttribute('class', /au-cell--next/)
    await expect(note).toHaveCount(0)

    // With the undo offer open too, the two stack.
    await cell(page, 3, 3).click() // the clue added above
    await page.getByRole('button', { name: 'Delete clue' }).click()
    await cell(page, 0, 0).click()
    await cell(page, 1, 2).click()
    await expect(note).toBeInViewport({ ratio: 1 })
    const undo = await page.locator('.au-toast__box:not(.au-toast__box--note)').boundingBox()
    const above = await note.boundingBox()
    expect(above.y + above.height).toBeLessThanOrEqual(undo.y)
  })

  test('Enter on a shared clue cell switches between its two clues', async ({ page }) => {
    await edit(page, sample)
    await cell(page, 2, 0).focus()
    const legend = page.locator('legend')
    await page.keyboard.press('Enter')
    await expect(legend).toHaveText('Clue 3 · 1 of 2 in cell') // no cell coordinates
    await page.keyboard.press('Enter')
    await expect(legend).toHaveText('Clue 4 · 2 of 2 in cell')
  })
})

test.describe('keys between the grid and the clue fields', () => {
  test.beforeEach(({ page }) => setLang(page, 'en'))
  const field = (page, name) => page.getByRole('combobox', { name, exact: true })

  test('a clue is added, written and given its path without leaving the keyboard', async ({ page }) => {
    const patches = await edit(page, board(2, 3))
    await cell(page, 0, 0).focus()
    await page.keyboard.press('Enter') // a new clue; focus stays for the arrows
    await expect(cell(page, 0, 0)).toBeFocused()
    await page.keyboard.press('F2')
    await expect(field(page, 'Clue')).toBeFocused()
    await expect(field(page, 'Clue')).toHaveAccessibleDescription('F2 returns to the grid')
    await page.keyboard.press('F2')
    await expect(cell(page, 0, 0)).toBeFocused()
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('Enter')
    await expect.poll(() => patches().at(-1)?.body.placements[0].path).toEqual(run(0, 1, 1))
    await page.keyboard.press('F2') // from a path cell: the selected clue
    await expect(field(page, 'Clue')).toBeFocused()
  })

  test('the first Escape closes the suggestions, the next returns to the grid', async ({ page }) => {
    await edit(page, sample)
    await cell(page, 0, 0).focus()
    await page.keyboard.press('F2') // nothing was selected
    await expect(page.locator('legend')).toHaveText('Clue 1')
    await field(page, 'Answer').fill('שמ')
    await expect(field(page, 'Answer')).toHaveAttribute('aria-expanded', 'true')
    await page.keyboard.press('Escape')
    await expect(field(page, 'Answer')).toHaveAttribute('aria-expanded', 'false')
    await expect(field(page, 'Answer')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(cell(page, 0, 0)).toBeFocused()
  })

  test('Shift+Enter adds a second clue to the cell and goes to its text', async ({ page }) => {
    await edit(page, sample)
    await cell(page, 1, 0).focus()
    await page.keyboard.press('Shift+Enter')
    await expect(page.locator('legend')).toHaveText('Clue 5 · 2 of 2 in cell')
    await expect(field(page, 'Clue')).toBeFocused()
  })

  test('F2 on any cell of a picture reaches its answer and returns to its clue cell', async ({ page }) => {
    await page.route('**/storage/v1/**', (route) => route.fulfill({ contentType: 'image/png', body: '' }))
    const photo = { id: 'c8', clue: 'מי בתמונה', answer: 'אב', length: 2, image: 'u/pic.webp', archived_at: null }
    const picture = { clueCellPos: { r: 0, c: 1 }, pictureAt: { r: 0, c: 0 }, path: run(0, 2, 2), clueId: 'c8' }
    await edit(page, board(3, 4, [picture]), { clues: [photo] })
    await cell(page, 1, 0).focus()
    await page.keyboard.press('F2')
    await expect(field(page, 'Answer')).toBeFocused()
    await page.keyboard.press('F2')
    await expect(cell(page, 0, 1)).toBeFocused()
  })
})

for (const [size, viewport] of [
  ['desktop', { width: 1280, height: 720 }],
  ['phone', { width: 393, height: 659 }],
]) {
  test.describe(`a non-Hebrew answer, on a ${size}`, () => {
    test.use({ viewport })

    test('is reported at the field before the clue has a path', async ({ page }) => {
      await setLang(page, 'en')
      await edit(page, board(2, 3))
      await cell(page, 0, 0).click()
      const answer = page.getByLabel('Answer', { exact: true })
      const error = page.getByRole('alert').filter({ hasText: 'only Hebrew letters' })
      await answer.fill('school')
      // Measured in one go: the page may still be scrolling.
      const gap = await error.evaluate((el) => {
        const field = el.previousElementSibling.querySelector('input')
        return el.getBoundingClientRect().top - field.getBoundingClientRect().bottom
      })
      expect(gap).toBeGreaterThanOrEqual(0)
      expect(gap).toBeLessThan(24) // right under the field
      await expect(answer).toHaveAttribute('aria-invalid', 'true')
      await expect(answer).toHaveAccessibleDescription(/only Hebrew letters.*F2 returns to the grid/)
      await answer.fill('שלום עולם') // two words and a final letter
      await expect(error).toHaveCount(0)
      await expect(answer).not.toHaveAttribute('aria-invalid')
      await expect(answer).toHaveAccessibleDescription('F2 returns to the grid')
    })
  })
}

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
    const live = page.locator('p[aria-live="polite"]')
    await page.keyboard.press('Enter')
    await expect(live).toHaveText('Clue 3 selected, 1 of 2 in its cell')
    await page.keyboard.press('Enter')
    await expect(live).toHaveText('Clue 4 selected, 2 of 2 in its cell')
  })

  test('"Done" hands focus back to the clue\'s cell', async ({ page }) => {
    await edit(page, sample)
    await cell(page, 1, 0).focus()
    await page.keyboard.press('Enter')
    await page.getByRole('button', { name: 'Done', exact: true }).press('Enter')
    await expect(page.locator('fieldset')).toHaveCount(0)
    await expect(cell(page, 1, 0)).toBeFocused()
  })

  test('"Delete clue" hands focus to Undo, and Dismiss to the clue\'s cell', async ({ page }) => {
    await edit(page, sample)
    await cell(page, 1, 0).focus()
    await page.keyboard.press('Enter')
    await page.getByRole('button', { name: 'Delete clue' }).press('Enter')
    await expect(page.locator('fieldset')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Undo' })).toBeFocused()
    await page.getByRole('button', { name: 'Dismiss' }).press('Enter')
    await expect(cell(page, 1, 0)).toBeFocused()
    await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0)
  })
})

test.describe('undoing a delete, on a phone', () => {
  test.use({ viewport: { width: 393, height: 659 } })
  test.beforeEach(({ page }) => setLang(page, 'en'))
  const photo = { id: 'c8', clue: 'מי בתמונה', answer: 'אב', length: 2, image: 'u/pic.webp', archived_at: null }
  // A picture clue over (0,0)-(1,1) and a text clue below it.
  const placements = [
    { clueCellPos: { r: 0, c: 1 }, pictureAt: { r: 0, c: 0 }, path: run(0, 2, 2), clueId: 'c8' },
    { clueCellPos: { r: 2, c: 0 }, path: run(2, 1, 2) },
  ]
  const toast = (page) => page.getByRole('status').filter({ hasText: 'Clue deleted.' })
  const deleteFirst = async (page) => {
    await page.route('**/storage/v1/**', (route) => route.fulfill({ contentType: 'image/png', body: '' }))
    const patches = await edit(page, board(3, 4, placements), { clues: [clue, photo] })
    await cell(page, 1, 0).click()
    await page.getByRole('button', { name: 'Delete clue' }).click()
    await expect.poll(() => patches().at(-1)?.body.placements).toEqual([placements[1]])
    await expect(cell(page, 0, 1)).toBeInViewport() // the page did not stay down by the form
    return patches
  }

  test('a clue comes back with its path and picture, selected', async ({ page }) => {
    const patches = await deleteFirst(page)
    await toast(page).getByRole('button', { name: 'Undo' }).click()
    await expect.poll(() => patches().at(-1)?.body.placements).toEqual(placements)
    await expect(page.locator('legend')).toHaveText('Clue 1')
    await expect(cell(page, 0, 1)).toBeFocused()
    await expect(toast(page)).toHaveCount(0)
  })

  test('"Write a new clue" on a picture clue focuses the answer field', async ({ page }) => {
    await page.route('**/storage/v1/**', (route) => route.fulfill({ contentType: 'image/png', body: '' }))
    // No clue in the bank has one letter, so the sheet offers to write one.
    const short = { ...placements[0], path: run(0, 2, 1) }
    await edit(page, board(3, 4, [short]), { clues: [clue, photo] })
    await cell(page, 1, 0).click()
    await page.getByRole('button', { name: 'Pick from my clues' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Write a new clue' }).click()
    await expect(page.getByRole('textbox', { name: 'Answer', exact: true })).toBeFocused()
  })

  test('the offer stays through typing in another clue, and goes once a path takes its place', async ({ page }) => {
    await deleteFirst(page)
    await cell(page, 2, 0).click()
    // The empty slot opens the picker's sheet, which is modal.
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
    await page.getByRole('textbox', { name: 'Clue' }).fill('ים')
    await expect(toast(page)).toBeVisible()
    await cell(page, 0, 3).click() // a new clue on the deleted one's path
    await expect(toast(page)).toHaveCount(0)
  })
})

test.describe('choosing a validation error', () => {
  test.use({ viewport: { width: 393, height: 659 } })
  test.beforeEach(({ page }) => setLang(page, 'en'))
  const entry = (page, n) => page.locator('.au-issue', { hasText: `Clue ${n}` }).first()
  const flash = (page) => page.locator('.au-flash')

  test('brings the clue cell into view and focuses it, also when already selected, with no sheet', async ({ page }) => {
    await edit(page, sample)
    // The second clue has no text: an empty slot.
    await entry(page, 2).click()
    await expect(cell(page, 1, 0)).toBeFocused()
    await expect(cell(page, 1, 0)).toBeInViewport()
    await expect(cell(page, 1, 0).locator('.au-flash')).toHaveCount(1)
    await expect(page.locator('legend')).toContainText('Clue 2')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(flash(page)).toHaveCount(0)

    await entry(page, 2).click()
    await expect(cell(page, 1, 0)).toBeFocused()
    await expect(cell(page, 1, 0)).toBeInViewport()
    await expect(cell(page, 1, 0).locator('.au-flash')).toHaveCount(1)
  })

  test('scrolls a wide board sideways and the page down to the cell', async ({ page }) => {
    await edit(page, board(21, 21, [{ clueCellPos: { r: 20, c: 20 }, path: [] }]))
    await expect(cell(page, 20, 20)).not.toBeInViewport()
    await entry(page, 1).click()
    await expect(cell(page, 20, 20)).toBeFocused()
    await expect(cell(page, 20, 20)).toBeInViewport({ ratio: 1 })
  })

  test('with reduced motion the highlight stays still, then goes', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await edit(page, sample)
    await entry(page, 2).click()
    await expect(flash(page)).toHaveCSS('animation-name', 'none')
    await expect(flash(page)).toHaveCount(0)
  })

  test('a clue cell outside the grid is only selected', async ({ page }) => {
    await edit(page, board(3, 3, [{ clueCellPos: { r: 5, c: 0 }, path: [] }]))
    await entry(page, 1).click()
    await expect(page.locator('legend')).toContainText('Clue 1')
    await expect(flash(page)).toHaveCount(0)
    await page.getByRole('button', { name: 'Delete clue' }).click()
    await expect(page.locator('.au-issue')).toHaveCount(0)
  })
})

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 393, height: 659 },
]) {
  test.describe(`crossing letters that differ, at ${viewport.width}px`, () => {
    test.use({ viewport })
    test.beforeEach(({ page }) => setLang(page, 'en'))

    test('mark the cell, name both clues and letters, and clear once fixed', async ({ page }) => {
      const snapshot = (clue, answer) => ({ clue, answer })
      await edit(
        page,
        board(4, 4, [
          { clueCellPos: { r: 1, c: 0 }, path: run(1, 1, 3), snapshot: snapshot('first', 'שמש') },
          {
            clueCellPos: { r: 0, c: 1 },
            path: [1, 2, 3].map((r) => ({ r, c: 1 })),
            snapshot: snapshot('second', 'דגל'),
          },
        ])
      )
      const marked = page.locator('.au-cell--conflict')
      await expect(page.locator('fieldset')).toHaveCount(0)
      await expect(marked).toHaveCount(1)
      await expect(cell(page, 1, 1)).toHaveAccessibleName(/crossing letters differ: ש and ד/)

      const line = 'Letter 1 of the answer is ד, but Clue 1 ("first") puts ש in the same cell.'
      const entry = page.locator('.au-issue', { hasText: line })
      await expect(entry).toContainText('Clue 2 ("second")')
      await entry.click()
      await expect(cell(page, 1, 1)).toBeFocused()
      const field = page.locator('fieldset').getByLabel('Answer', { exact: true })
      // The key back to the grid is described too.
      await expect(field).toHaveAccessibleDescription(`${line} F2 returns to the grid`)
      await expectAccessible(page)

      await field.fill('שגל')
      await expect(marked).toHaveCount(0)
      await expect(entry).toHaveCount(0)
      await expect(page.locator('fieldset')).not.toContainText('in the same cell')
      await expect(field).toHaveAccessibleDescription('F2 returns to the grid')
    })
  })
}
test.describe('undoing an added clue, on a phone', () => {
  test.use({ viewport: { width: 393, height: 659 } })
  test.beforeEach(({ page }) => setLang(page, 'en'))
  // A path and nothing typed: an empty slot, which selecting would open in the picker's sheet.
  const placements = [{ clueCellPos: { r: 0, c: 0 }, path: run(0, 1, 2) }]
  const toast = (page) => page.getByRole('status').filter({ hasText: 'Clue added.' })

  test('Undo after a stray tap leaves the clue, selection and path as before', async ({ page }) => {
    const patches = await edit(page, board(4, 4, placements))
    await cell(page, 0, 0).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
    await cell(page, 3, 3).click()
    await expect.poll(() => patches().at(-1)?.body.placements).toHaveLength(2)
    await toast(page).getByRole('button', { name: 'Undo' }).click()
    await expect.poll(() => patches().at(-1)?.body.placements).toEqual(placements)
    await expect(page.locator('legend')).toContainText('Clue 1')
    await expect(cell(page, 0, 2)).toHaveAccessibleName(/step 2 of the selected path/)
    await expect(cell(page, 3, 3)).toBeFocused()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(toast(page)).toHaveCount(0)
  })

  test('with nothing selected, Undo leaves no clue', async ({ page }) => {
    const patches = await edit(page, board(4, 4))
    await cell(page, 1, 1).click()
    await toast(page).getByRole('button', { name: 'Undo' }).click()
    await expect.poll(() => patches().at(-1)?.body.placements).toEqual([])
    await expect(page.locator('fieldset')).toHaveCount(0)
  })

  test('the offer goes once the added clue gets a letter or a path step', async ({ page }) => {
    await edit(page, board(4, 4))
    await cell(page, 0, 0).click()
    await expect(toast(page)).toBeVisible()
    await page.getByRole('textbox', { name: 'Clue' }).fill('a')
    await expect(toast(page)).toHaveCount(0)
    await cell(page, 2, 0).click()
    await expect(toast(page)).toBeVisible()
    await cell(page, 2, 1).click()
    await expect(toast(page)).toHaveCount(0)
    await cell(page, 2, 1).click() // taking the step back does not revive the offer
    await expect(toast(page)).toHaveCount(0)
  })
})

test.describe('a path as long as its answer', () => {
  test.use({ viewport: { width: 1440, height: 900 } })
  test.beforeEach(({ page }) => setLang(page, 'en'))
  const finished = { clueCellPos: { r: 0, c: 0 }, path: run(0, 1, 3), clueId: 'c9' }
  const extend = (page) => page.getByRole('button', { name: 'Extend path' })

  test('a click beside it adds a clue, also straight ahead', async ({ page }) => {
    const patches = await edit(page, board(4, 5, [finished]))
    for (const [r, c] of [
      [1, 3], // beside the last letter
      [0, 4], // straight ahead of it
    ]) {
      await cell(page, 0, 0).click()
      await cell(page, r, c).click()
      await expect(page.locator('legend')).toContainText('Clue 2')
      await expect(page.getByRole('combobox', { name: 'Clue', exact: true })).toHaveValue('')
      await expect(page.getByRole('combobox', { name: 'Answer', exact: true })).toHaveValue('')
      await expect.poll(() => patches().at(-1)?.body.placements).toHaveLength(2)
      expect(patches().at(-1).body.placements[0]).toEqual(finished)
      await page.getByRole('status').filter({ hasText: 'Clue added.' }).getByRole('button', { name: 'Undo' }).click()
      await expect.poll(() => patches().at(-1)?.body.placements).toHaveLength(1)
    }
  })

  test('"Extend path" adds a fourth cell, until another clue is selected', async ({ page }) => {
    const other = { clueCellPos: { r: 2, c: 0 }, path: [] }
    const patches = await edit(page, board(4, 5, [finished, other]))
    await cell(page, 0, 0).click()
    await extend(page).click()
    await expect(extend(page)).toBeFocused()
    await expect(extend(page)).toHaveAttribute('aria-pressed', 'true')
    await cell(page, 0, 4).click()
    await expect.poll(() => patches().at(-1)?.body.placements[0].path).toEqual(run(0, 1, 4))
    await cell(page, 2, 0).click()
    await expect(extend(page)).toHaveCount(0)
    await cell(page, 0, 0).click()
    await expect(extend(page)).toHaveAttribute('aria-pressed', 'false')
  })

  test('on a phone "Extend path" is a full tap target', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 659 })
    await edit(page, board(4, 5, [finished]))
    await cell(page, 0, 0).click()
    expect((await extend(page).boundingBox()).height).toBeGreaterThanOrEqual(44)
  })
})

test.describe('moving a clue', () => {
  test.use({ viewport: { width: 1440, height: 900 } })
  test.beforeEach(({ page }) => setLang(page, 'en'))
  const placements = [
    { clueCellPos: { r: 0, c: 0 }, path: run(0, 1, 2), clueId: 'c9' },
    { clueCellPos: { r: 2, c: 0 }, path: run(2, 1, 2) },
  ]
  const drag = (page, from, to) =>
    cell(page, ...from)
      .getByRole('button')
      .first()
      .dragTo(cell(page, ...to))
  const moved = [{ ...placements[0], clueCellPos: { r: 1, c: 0 }, path: run(1, 1, 2) }, placements[1]]

  test('the path moves with the clue, and Undo puts both back', async ({ page }) => {
    const patches = await edit(page, board(4, 4, placements))
    await drag(page, [0, 0], [1, 0])
    await expect.poll(() => patches().at(-1)?.body.placements).toEqual(moved)
    const toast = page.getByRole('status').filter({ hasText: 'Clue moved.' })
    await toast.getByRole('button', { name: 'Undo' }).click()
    await expect.poll(() => patches().at(-1)?.body.placements).toEqual(placements)
    await expect(cell(page, 0, 0)).toBeFocused()
    await expect(toast).toHaveCount(0)
  })

  test('the offer goes once the moved path is edited', async ({ page }) => {
    await edit(page, board(4, 4, placements))
    await drag(page, [0, 0], [1, 0])
    const toast = page.getByRole('status').filter({ hasText: 'Clue moved.' })
    await expect(toast).toBeVisible()
    await cell(page, 1, 2).click() // takes the last path cell back
    await expect(toast).toHaveCount(0)
    await cell(page, 1, 2).click() // drawing it again does not revive the offer
    await expect(toast).toHaveCount(0)
  })

  test("a drop on another answer's letter says why", async ({ page }) => {
    const patches = await edit(page, board(4, 4, placements))
    await drag(page, [0, 0], [2, 1])
    await expect(page.locator('.au-toast__box--note')).toContainText('a letter of another answer')
    await expect(page.locator('legend')).toContainText('Clue 1')
    expect(patches()).toHaveLength(0)
  })

  test('a path with no room is cleared only if confirmed', async ({ page }) => {
    const patches = await edit(page, board(4, 4, placements))
    let asked = ''
    page.once('dialog', (dialog) => {
      asked = dialog.message()
      return dialog.dismiss()
    })
    await drag(page, [0, 0], [1, 3])
    await expect.poll(() => asked).toContain('clear the path')
    await expect(cell(page, 0, 0).getByRole('button')).toBeVisible()
    await expect(page.getByRole('status').filter({ hasText: 'Clue moved.' })).toHaveCount(0)
    expect(patches()).toHaveLength(0)

    page.once('dialog', (dialog) => dialog.accept())
    await drag(page, [0, 0], [1, 3])
    await expect
      .poll(() => patches().at(-1)?.body.placements[0])
      .toEqual({ ...placements[0], clueCellPos: { r: 1, c: 3 }, path: [] })
  })
})

test.describe('two clues in one cell, on touch', () => {
  test.use({ hasTouch: true, viewport: { width: 375, height: 667 } })
  test.beforeEach(({ page }) => setLang(page, 'en'))
  const at = { r: 0, c: 0 }
  const other = (page) => page.getByRole('button', { name: 'Other clue in this cell' })
  const half = (page, n) => cell(page, 0, 0).getByRole('button', { name: new RegExp(`^Clue ${n} of 2`) })
  // No paths, so no empty slot: nothing opens the picker's sheet.
  const pair = [
    { clueCellPos: at, path: [] },
    { clueCellPos: at, path: [] },
  ]

  test('there is no "+ clue" slot, and the form adds the second clue', async ({ page }) => {
    await edit(page, board(4, 4, [pair[0]]))
    await cell(page, 0, 0).tap()
    await expect(page.locator('legend')).toHaveText('Clue 1')
    await expect(page.locator('.au-slot')).toHaveCount(0)
    await expect(other(page)).toHaveCount(0)
    await page.getByRole('button', { name: 'Add second clue here' }).tap()
    await expect(page.locator('legend')).toHaveText('Clue 2 · 2 of 2 in cell')
  })

  test('tapping the selected half and the form button each select the other clue', async ({ page }) => {
    await edit(page, board(4, 4, pair))
    const legend = page.locator('legend')
    await half(page, 1).tap()
    await expect(legend).toHaveText('Clue 1 · 1 of 2 in cell')
    await half(page, 1).tap()
    await expect(legend).toHaveText('Clue 2 · 2 of 2 in cell')
    await half(page, 2).tap()
    await expect(legend).toHaveText('Clue 1 · 1 of 2 in cell')
    await other(page).tap()
    await expect(legend).toHaveText('Clue 2 · 2 of 2 in cell')
    await expect(other(page)).toBeFocused()
    await other(page).tap()
    await expect(legend).toHaveText('Clue 1 · 1 of 2 in cell')
    await expect(other(page)).toBeFocused()
  })

  test('the button to an empty slot opens the sheet, and closing it leaves focus on the button', async ({ page }) => {
    // The first clue has text; the second is a path with nothing typed.
    const full = { clueCellPos: at, path: run(0, 1, 3), clueId: 'c9' }
    await edit(page, board(4, 4, [full, { clueCellPos: at, path: [{ r: 1, c: 0 }] }]))
    await half(page, 1).tap()
    await other(page).tap()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).tap()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.locator('legend')).toHaveText('Clue 2 · 2 of 2 in cell')
    await expect(other(page)).toBeFocused()
  })
})

test('with a mouse the selected clue still has the "+ clue" slot', async ({ page }) => {
  await setLang(page, 'en')
  await edit(page, sample)
  await cell(page, 1, 0).click()
  await expect(cell(page, 1, 0).locator('.au-slot')).toBeVisible()
})

for (const [name, use, width] of [
  ['a touch screen hides the keyboard help', { hasTouch: true, viewport: { width: 393, height: 659 } }, 1],
  ['a mouse screen shows the keyboard help', { viewport: { width: 1440, height: 900 } }],
]) {
  test.describe(name, () => {
    test.use(use)

    test('under the grid, which it still describes', async ({ page }) => {
      await setLang(page, 'en')
      await edit(page, sample)
      const note = page.getByText(/^Keyboard: arrows move/)
      // toBeVisible passes for the hidden note too: it is 1px wide.
      const { width: shown } = await note.boundingBox()
      if (width) expect(shown).toBe(width)
      else expect(shown).toBeGreaterThan(100)
      await expect(page.getByRole('grid')).toHaveAccessibleDescription(/^Keyboard: arrows move/)
    })
  })
}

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

test.describe('the full text of a clue', () => {
  test.use({ viewport: { width: 1440, height: 900 } })
  test.beforeEach(({ page }) => setLang(page, 'en'))
  const texts = [
    'A very long clue that no cell of this grid has any chance of showing in full',
    'The first of the two clues that share one cell here',
    'The second of them, with just as much to say',
  ]
  const snapshot = (text) => ({ clue: text, answer: 'שמש', length: 3 })
  const draft = board(20, 20, [
    { clueCellPos: { r: 0, c: 0 }, path: run(0, 1, 3), snapshot: snapshot(texts[0]) },
    { clueCellPos: { r: 19, c: 0 }, path: run(19, 1, 3), snapshot: snapshot(texts[1]) },
    { clueCellPos: { r: 19, c: 0 }, path: [], snapshot: snapshot(texts[2]) },
  ])
  const peek = (page) => page.locator('.au-peek')

  test('shows on hover, is kept under the pointer and closes on Escape and on leaving', async ({ page }) => {
    await edit(page, draft)
    await cell(page, 0, 0).hover()
    await expect(peek(page)).toHaveText(texts[0])
    await peek(page).hover()
    await page.waitForTimeout(500)
    await expect(peek(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(peek(page)).toHaveCount(0)
    await cell(page, 0, 5).hover()
    await cell(page, 0, 0).hover()
    await expect(peek(page)).toBeVisible()
    await cell(page, 0, 5).hover()
    await expect(peek(page)).toHaveCount(0)
  })

  test('a scroll closes the popup that the mouse opened', async ({ page }) => {
    await edit(page, draft)
    await cell(page, 0, 0).hover()
    await expect(peek(page)).toBeVisible()
    await page.mouse.wheel(0, 200)
    await expect(peek(page)).toHaveCount(0)
  })

  test('shows both clues of a cell that keyboard focus has to scroll to', async ({ page }) => {
    await edit(page, draft)
    await cell(page, 0, 0).focus()
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowRight')
    await expect(peek(page)).toHaveText(texts[0])
    await expect(cell(page, 19, 0)).not.toBeInViewport()
    for (let i = 0; i < 19; i++) await page.keyboard.press('ArrowDown')
    await expect(cell(page, 19, 0)).toBeInViewport()
    await expect(peek(page).locator('p')).toHaveText([texts[1], texts[2]])
    // It moved with its cell and is on the screen, beside it.
    await expect(peek(page)).toBeInViewport({ ratio: 1 })
    await expect
      .poll(async () => {
        const popup = await peek(page).boundingBox()
        return Math.abs(popup.y + popup.height - (await cell(page, 19, 0).boundingBox()).y)
      })
      .toBeLessThanOrEqual(1)
    await page.keyboard.press('Escape')
    await expect(peek(page)).toHaveCount(0)
    await expect(cell(page, 19, 0)).toBeFocused()
    // It also goes when focus leaves the cell, as F2 takes it to the clue fields.
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowRight')
    await expect(peek(page)).toBeVisible()
    await page.keyboard.press('F2')
    await expect(cell(page, 19, 0)).not.toBeFocused()
    await expect(peek(page)).toHaveCount(0)
  })
})

test('at 32px cells no arrow reaches the answer letter', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 659 })
  // Straight and bent, to every side of its clue cell that stays on the board.
  const clues = [
    [{ r: 0, c: 0 }, run(0, 1, 2)],
    [
      { r: 0, c: 4 },
      [
        { r: 1, c: 4 },
        { r: 1, c: 5 },
      ],
    ],
    [
      { r: 3, c: 4 },
      [
        { r: 3, c: 3 },
        { r: 4, c: 3 },
      ],
    ],
    [
      { r: 6, c: 1 },
      [
        { r: 5, c: 1 },
        { r: 5, c: 0 },
      ],
    ],
  ]
  const placements = clues.map(([clueCellPos, path]) => ({
    clueCellPos,
    path,
    snapshot: { clue: 'רמז', answer: 'לק', length: 2 },
  }))
  await edit(page, board(8, 20, placements))
  expect((await cell(page, 0, 0).boundingBox()).width).toBeLessThan(33)
  await page.evaluate(() => document.fonts.ready) // eslint-disable-line no-undef -- runs in the browser
  const overlaps = await page.getByRole('grid').evaluate((grid) => {
    const arrows = [...grid.querySelectorAll('svg')].flatMap((svg) =>
      [...svg.querySelectorAll('path, polygon')].map((shape) => shape.getBoundingClientRect())
    )
    // The letter is a bare text node of its cell. A range gives the line it stands on; the font says how much
    // of that line the letter inks.
    const ctx = grid.ownerDocument.createElement('canvas').getContext('2d')
    const letters = [...grid.querySelectorAll('.au-cell--answer')].flatMap((cell) =>
      [...cell.childNodes]
        .filter((node) => node.nodeType === 3 && node.textContent.trim())
        .map((node) => {
          const range = grid.ownerDocument.createRange()
          range.selectNodeContents(node)
          const line = range.getBoundingClientRect()
          ctx.font = grid.ownerDocument.defaultView.getComputedStyle(cell).font
          const ink = ctx.measureText(node.textContent.trim())
          const baseline = line.top + ink.fontBoundingBoxAscent
          return {
            left: line.left,
            right: line.right,
            top: baseline - ink.actualBoundingBoxAscent,
            bottom: baseline + ink.actualBoundingBoxDescent,
          }
        })
    )
    const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
    return {
      arrows: arrows.length,
      letters: letters.length,
      hits: arrows.filter((a) => letters.some((b) => overlap(a, b))).length,
    }
  })
  expect(overlaps).toEqual({ arrows: 8, letters: 8, hits: 0 })
})

test.describe('the side column', () => {
  test.beforeEach(({ page }) => setLang(page, 'en'))
  // No clue text in the last two, so the error list makes the column longer than the screen.
  const big = board(20, 20, [
    { clueCellPos: { r: 0, c: 0 }, path: run(0, 1, 3), clueId: 'c9' },
    { clueCellPos: { r: 1, c: 0 }, path: [] },
    { clueCellPos: { r: 2, c: 0 }, path: [] },
  ])
  const side = (page) => page.locator('.au-editor__side')
  const fields = (page) => [
    page.getByRole('combobox', { name: 'Clue', exact: true }),
    page.getByRole('combobox', { name: 'Answer', exact: true }),
  ]
  async function expectBeside(page) {
    const gridBox = await page.locator('.au-gridscroll').boundingBox()
    for (const field of fields(page)) {
      await expect(field).toBeInViewport({ ratio: 1 })
      const box = await field.boundingBox()
      // Right to left or not, no overlap sideways.
      expect(box.x >= gridBox.x + gridBox.width || box.x + box.width <= gridBox.x).toBe(true)
    }
  }

  test('on a desktop the fields stay in view beside the grid, and a picked clue shows them', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await edit(page, big)
    await cell(page, 0, 0).click()
    await expectBeside(page)
    await cell(page, 19, 0).evaluate((el) => el.scrollIntoView({ block: 'end', behavior: 'instant' }))
    await expect(cell(page, 19, 0)).toBeInViewport()
    await expectBeside(page)

    const toEnd = () => side(page).evaluate((el) => el.scrollTo(0, el.scrollHeight))
    const top = () => side(page).evaluate((el) => el.scrollTop)
    // Down at the error list: a clue picked there, then the same one picked in the grid, shows its fields.
    await toEnd()
    expect(await top()).toBeGreaterThan(0)
    await page.locator('.au-issue').first().click()
    expect(await top()).toBe(0)
    await toEnd()
    await page.locator('[data-cell="1-0"] .au-clue').click()
    expect(await top()).toBe(0)
  })

  test('at 960px (150% zoom) the grid is not clipped sideways', async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 600 })
    await edit(page, big)
    const hidden = await page.locator('.au-gridscroll').evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(hidden).toBeLessThanOrEqual(0)
  })

  test('below 1100px it is under the grid, which takes the full width', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 })
    await edit(page, big)
    const gridBox = await page.locator('.au-gridscroll').boundingBox()
    expect(gridBox.width).toBeGreaterThan(650)
    expect((await side(page).boundingBox()).y).toBeGreaterThanOrEqual(gridBox.y + gridBox.height)
  })
})

test.describe('a phone on its side', () => {
  for (const [width, height] of [
    [852, 393],
    [915, 412],
  ]) {
    test(`at ${width}×${height} a 7×7 grid fits the height, and a 21×21 one keeps 32px cells`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await edit(page, board(7, 7))
      const box = await page.locator('.au-gridscroll').boundingBox()
      expect(box.height).toBeLessThanOrEqual(height)
      expect((await cell(page, 0, 0).boundingBox()).width).toBeGreaterThanOrEqual(32)
      await edit(page, board(21, 21))
      const side = (await cell(page, 0, 0).boundingBox()).width
      expect(side).toBeGreaterThanOrEqual(32)
      expect(side).toBeLessThan(33)
    })
  }
})

// The path is in the last row: in one column the form is under the whole grid.
for (const viewport of [
  { width: 393, height: 659 },
  { width: 768, height: 1024 },
  { width: 852, height: 393 },
]) {
  test.describe(`the clue fields, at ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport })
    test.beforeEach(({ page }) => setLang(page, 'en'))
    const dock = (page) => page.locator('.au-dock').getByRole('button')
    const field = (page) => page.locator('fieldset input').first()
    const scrollTo = (page, y) =>
      page.locator('html').evaluate((el, to) => el.ownerDocument.defaultView.scrollTo(0, to), y)

    test('one tap reaches the field with the path still in view, and swiping adds nothing', async ({ page }) => {
      const patches = await edit(
        page,
        board(12, 6, [{ clueCellPos: { r: 11, c: 0 }, path: run(11, 1, 3), clueId: 'c9' }])
      )
      await cell(page, 11, 0).click()
      await expect(page.locator('legend')).toHaveText('Clue 1')
      // The bar is there only when the field is not.
      await scrollTo(page, 0)
      const offScreen = await field(page).evaluate((el) => {
        const { top, bottom, height } = el.getBoundingClientRect()
        return Math.min(bottom, el.ownerDocument.defaultView.innerHeight) - Math.max(top, 0) < height / 2
      })
      if (offScreen) {
        await expect(dock(page)).toHaveText('Clue 1 · Edit')
        await dock(page).click()
      } else {
        await field(page).click()
      }
      await expect(field(page)).toBeFocused()
      await expect(field(page)).toBeInViewport({ ratio: 1 })
      await expect(dock(page)).toHaveCount(0)
      await expect(cell(page, 11, 3)).toBeInViewport()

      // Away from the field the bar comes back, and nothing is added on the way.
      await scrollTo(page, 100000)
      await expect(dock(page)).toBeVisible()
      // It covers none of the page's end.
      await scrollTo(page, 100000)
      const bar = await page.locator('.au-dock').boundingBox()
      const last = await page.locator('.lp-footer a').last().boundingBox()
      expect(last.y + last.height).toBeLessThanOrEqual(bar.y)
      await scrollTo(page, 0)
      await page.waitForTimeout(1500)
      expect(patches()).toHaveLength(0)
    })
  })
}

test.describe('the bar to the clue fields', () => {
  test.use({ viewport: { width: 393, height: 659 } })
  test.beforeEach(({ page }) => setLang(page, 'en'))
  const clueAt = { clueCellPos: { r: 0, c: 0 }, path: run(0, 1, 3), clueId: 'c9' }

  test('is not there in cells mode, on a read-only board or on a desktop', async ({ page }) => {
    await edit(page, board(12, 6, [clueAt]))
    await cell(page, 0, 0).click()
    await expect(page.locator('.au-dock')).toBeVisible()
    await page.getByRole('button', { name: 'Cells (block / open)' }).click()
    await expect(page.locator('.au-dock')).toHaveCount(0)
    await page.getByRole('button', { name: 'Clues & paths' }).click()
    await expect(page.locator('.au-dock')).toBeVisible()
    await page.setViewportSize({ width: 1280, height: 500 })
    await expect(page.locator('.au-dock')).toHaveCount(0)
  })

  test("sits under the undo offer, and reaches a picture clue's answer field", async ({ page }) => {
    await page.route('**/storage/v1/**', (route) => route.fulfill({ contentType: 'image/png', body: '' }))
    const photo = { id: 'c8', clue: 'מי בתמונה', answer: 'אב', length: 2, image: 'u/pic.webp', archived_at: null }
    const picture = { clueCellPos: { r: 0, c: 1 }, pictureAt: { r: 0, c: 0 }, path: run(0, 2, 2), clueId: 'c8' }
    await edit(page, board(12, 6, [picture]), { clues: [photo] })
    await cell(page, 1, 0).click()
    await page.locator('.au-dock button').click()
    await expect(page.getByRole('textbox', { name: 'Answer', exact: true })).toBeFocused()

    await cell(page, 5, 0).click() // a new clue: the offer to take it back shows
    await cell(page, 5, 0).evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }))
    const offer = await page.locator('.au-toast__box').boundingBox()
    const bar = await page.locator('.au-dock').boundingBox()
    expect(offer.y + offer.height).toBeLessThanOrEqual(bar.y)
  })
})

test.describe('saving, restoring and publishing', () => {
  test.beforeEach(({ page }) => setLang(page, 'en'))
  const title = (page) => page.getByLabel('title', { exact: true })
  const myBoards = (page) => page.getByRole('link', { name: '← My boards' })
  const restoreButton = (page) => page.getByRole('button', { name: 'Restore them' })
  // The URL changes before the editor is gone, so going back is safe only once the next page shows.
  const boardsSection = (page) => page.getByRole('region', { name: 'My boards' })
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

  for (const when of ['before', 'after']) {
    test(`clue text the row cannot hold is still offered when leaving ${when} the autosave`, async ({ page }) => {
      await edit(page, board(1, 4, [{ clueCellPos: { r: 0, c: 0 }, path: run(0, 1, 3) }]))
      await page.getByRole('button', { name: /^Clue 1 of 1/ }).click()
      await page.getByPlaceholder('clue', { exact: true }).fill('כוכב יום')
      if (when === 'after') await expect(page.getByRole('status').first()).toHaveText('Saved')
      await myBoards(page).click()
      await expect(boardsSection(page)).toBeVisible()
      await page.goBack()
      await restoreButton(page).click()
      await page.getByRole('button', { name: /^Clue 1 of 1: כוכב יום/ }).click()
      await expect(page.getByPlaceholder('clue', { exact: true })).toHaveValue('כוכב יום')
    })
  }

  test('reopening while the closing save is still on its way waits for it, without a false conflict', async ({
    page,
  }) => {
    // A server that, like the real one, rejects a save made against an older row.
    const server = board(1, 4)
    let version = 0
    const patch = (req) => {
      if (new URL(req.url()).searchParams.get('updated_at') !== `eq.${server.updated_at}`) return { body: [] }
      Object.assign(server, JSON.parse(req.postData()), { updated_at: `2026-01-01T00:00:0${++version}Z` })
      return { body: [{ updated_at: server.updated_at }] }
    }
    await edit(page, server, { patch })
    await page.route('**/rest/v1/boards*', async (route) => {
      if (route.request().method() === 'PATCH') await new Promise((r) => setTimeout(r, 1500))
      await route.fallback()
    })
    await title(page).fill('ראשון')
    await myBoards(page).click()
    await expect(boardsSection(page)).toBeVisible()
    await page.goBack()
    await expect(title(page)).toHaveValue('ראשון')
    await expect(restoreButton(page)).toHaveCount(0)
    await title(page).fill('שני')
    await expect.poll(() => server.title).toBe('שני')
    await expect(page.getByRole('status').first()).toHaveText('Saved')
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  test('a clue reaching the bank while the board reopens does not change the row behind its back', async ({ page }) => {
    const server = board(1, 4, [{ clueCellPos: { r: 0, c: 0 }, path: run(0, 1, 3) }])
    let version = 0
    const patch = (req) => {
      if (new URL(req.url()).searchParams.get('updated_at') !== `eq.${server.updated_at}`) return { body: [] }
      Object.assign(server, JSON.parse(req.postData()), { updated_at: `2026-01-01T00:00:0${++version}Z` })
      return { body: [{ updated_at: server.updated_at }] }
    }
    const patches = await edit(page, server, { patch })
    const json = { 'access-control-allow-origin': '*', 'content-type': 'application/json' }
    let bankAnswered = false
    await page.route('**/rest/v1/clue_bank*', async (route) => {
      if (route.request().method() !== 'POST') return route.fallback()
      await new Promise((r) => setTimeout(r, 1500))
      const [pair] = route.request().postDataJSON()
      await route.fulfill({ status: 201, headers: json, body: JSON.stringify([{ ...clue, id: 'c10', ...pair }]) })
      bankAnswered = true
    })

    await page.getByRole('button', { name: /^Clue 1 of 1/ }).click()
    await page.getByPlaceholder('clue', { exact: true }).fill('כוכב לכת')
    await page.getByPlaceholder('answer', { exact: true }).fill('נגה')
    await expect(page.getByRole('status').first()).toHaveText('Saved')
    const sentBefore = patches().length
    await myBoards(page).click() // leaving the field sends the pair to the bank
    await expect(boardsSection(page)).toBeVisible()
    // The next load reads the row at once but answers only after the bank has.
    await page.route('**/rest/v1/boards*', async (route) => {
      const req = route.request()
      if (req.method() !== 'GET' || !req.headers().accept?.includes('vnd.pgrst.object')) return route.fallback()
      const body = JSON.stringify(server)
      await new Promise((r) => setTimeout(r, 2500))
      await route.fulfill({ status: 200, headers: json, body })
    })
    await page.goBack()
    await expect(page.getByRole('grid')).toBeVisible()
    expect(bankAnswered).toBe(true)
    expect(patches()).toHaveLength(sentBefore)
    await expect(restoreButton(page)).toBeVisible() // the typed text is still there to restore
    await page.getByRole('button', { name: 'Discard' }).click()
    await title(page).fill('שני')
    await expect.poll(() => server.title).toBe('שני')
    await expect(page.getByRole('alert').filter({ hasText: 'changed elsewhere' })).toHaveCount(0)
  })

  test('an edit made while a save was failing is sent on leaving', async ({ page }) => {
    await edit(page, board(1, 4))
    const sent = []
    await page.route('**/rest/v1/boards*', async (route) => {
      if (route.request().method() !== 'PATCH') return route.fallback()
      sent.push(route.request().postDataJSON().title)
      if (sent.length > 1) return route.fallback()
      await new Promise((r) => setTimeout(r, 1500))
      return route.abort()
    })
    await title(page).fill('ראשון')
    await expect.poll(() => sent.length).toBe(1)
    await title(page).fill('שני')
    await myBoards(page).click()
    await expect.poll(() => sent).toEqual(['ראשון', 'שני'])
  })

  test('a save answered with a server error is sent again, a refused one waits for the next edit', async ({ page }) => {
    const replies = [
      { status: 503, body: { code: 'PGRST002', message: 'schema cache' } },
      { status: 200, body: [{ updated_at: '2026-01-02T00:00:00Z' }] },
      { status: 400, body: { code: '23514', message: 'title check' } },
    ]
    const patches = await edit(page, board(1, 4), { patch: () => replies.shift() })
    await title(page).fill('ראשון')
    await expect.poll(() => patches().length, { timeout: 10_000 }).toBe(2)
    await title(page).fill('שני')
    await expect(page.getByRole('status').filter({ hasText: /השמירה נדחתה|Save rejected/ })).toBeVisible()
    await expect(page.getByText('title check')).toHaveCount(0) // a constraint's text is not shown
    await expect(page.getByRole('button', { name: 'Sign in' })).toHaveCount(0)
    await page.waitForTimeout(2500) // longer than the first retry delay
    expect(patches()).toHaveLength(3)
  })

  const expired = { status: 401, body: { code: 'PGRST301', message: 'JWT expired' } }
  const signInAgain = (page) => page.getByRole('alert').filter({ hasText: 'sign in again' })

  test('a save rejected for the session offers sign-in, and the edit is there afterwards', async ({ page }) => {
    let signedIn = false
    const patch = () => (signedIn ? { body: [{ updated_at: '2026-01-02T00:00:00Z' }] } : expired)
    const patches = await edit(page, board(1, 4), { patch })
    await title(page).fill('שינוי')
    const button = signInAgain(page).getByRole('button', { name: 'Sign in' })
    const url = await authorizeUrl(page, button)
    expect(url.searchParams.get('redirect_to')).toMatch(/\/author\/b1$/)
    signedIn = true
    await page.goto('/author/b1')
    await restoreButton(page).click()
    await expect.poll(() => patches().at(-1).body.title).toBe('שינוי')
    await expect(page.getByRole('status').first()).toHaveText('Saved')
    await expect(signInAgain(page)).toHaveCount(0)
  })

  test('the sign-in offer stays through a server error and goes away once a retry is accepted', async ({ page }) => {
    const down = { status: 503, body: { code: 'PGRST002', message: 'schema cache' } }
    const replies = [expired, down, { body: [{ updated_at: '2026-01-02T00:00:00Z' }] }]
    const patches = await edit(page, board(1, 4), { patch: () => replies.shift() })
    await title(page).fill('שינוי')
    await expect(signInAgain(page)).toBeVisible()
    await expect.poll(() => patches().length, { timeout: 10_000 }).toBe(2)
    await expect(signInAgain(page)).toBeVisible()
    await expect(page.getByRole('status').first()).toHaveText('Saved', { timeout: 10_000 })
    await expect(signInAgain(page)).toHaveCount(0)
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

  test('restoring edits made on an older save asks before overwriting', async ({ page }) => {
    const row = board(1, 4)
    const stale = { id: 'b1', title: 'ישן', rows: 1, cols: 4, cells: row.cells, placements: [] }
    await page.addInitScript(
      (value) => localStorage.setItem('author:draft:b1', value),
      JSON.stringify({ draft: stale, dirty: true, base: '2025-01-01T00:00:00Z' })
    )
    const patches = await edit(page, row)
    await restoreButton(page).click()
    await expect(page.getByRole('alert')).toContainText('This board changed elsewhere')
    await expect(title(page)).toHaveValue('ישן')
    await page.waitForTimeout(2000) // longer than the autosave delay
    expect(patches()).toHaveLength(0)
    await page.getByRole('button', { name: 'Overwrite' }).click()
    await expect.poll(() => patches().map((p) => p.body.title)).toEqual(['ישן'])
  })

  for (const [choice, kept] of [
    ['Restore them', 'ישן'],
    ['Discard', 'לוח'],
  ]) {
    test(`the editor is read-only until the restore offer is answered: ${choice}`, async ({ page }) => {
      const row = board(1, 4)
      const copy = { id: 'b1', title: 'ישן', rows: 1, cols: 4, cells: row.cells, placements: [] }
      const stored = JSON.stringify({ draft: copy, dirty: true, base: row.updated_at })
      await page.addInitScript((value) => localStorage.setItem('author:draft:b1', value), stored)
      const patches = await edit(page, row)
      await expect(title(page)).toBeDisabled()
      await cell(page, 0, 0).click()
      await expect(page.locator('fieldset')).toHaveCount(0)
      expect(await page.evaluate(() => localStorage.getItem('author:draft:b1'))).toBe(stored)
      expect(patches()).toHaveLength(0)
      await page.getByRole('button', { name: choice }).click()
      await expect(title(page)).toBeEnabled()
      await expect(title(page)).toHaveValue(kept)
    })
  }

  test('Publish waits for the restore offer to be answered', async ({ page }) => {
    const row = board(1, 4, linked)
    const copy = { id: 'b1', title: 'ישן', rows: 1, cols: 4, cells: row.cells, placements: [] }
    await page.addInitScript(
      (value) => localStorage.setItem('author:draft:b1', value),
      JSON.stringify({ draft: copy, dirty: true, base: row.updated_at })
    )
    await edit(page, row)
    const publish = page.getByRole('button', { name: 'Publish', exact: true })
    await expect(publish).toBeDisabled()
    await page.getByRole('button', { name: 'Discard' }).click()
    await expect(publish).toBeEnabled()
  })

  test('a server draft keeps its board id, even when restoring a copy with another', async ({ page }) => {
    const row = board(1, 4, linked)
    const copy = { id: 'board-2', title: 'ישן', rows: 1, cols: 4, cells: row.cells, placements: [] }
    await page.addInitScript(
      (value) => localStorage.setItem('author:draft:b1', value),
      JSON.stringify({ draft: copy, dirty: true, base: row.updated_at })
    )
    await edit(page, row)
    const id = page.getByLabel('id', { exact: true })
    await expect(id).toHaveCount(0)
    await restoreButton(page).click()
    await expect(title(page)).toHaveValue('ישן')
    await expect(id).toHaveCount(0)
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

  test('Reload asks first, and cancelling keeps the local edit', async ({ page }) => {
    await edit(page, board(1, 4), { patch: () => ({ body: [] }) })
    await title(page).fill('שינוי')
    await expect(page.getByRole('alert')).toContainText('This board changed elsewhere')
    const asked = []
    page.on('dialog', (d) => {
      asked.push(d.message())
      return d.dismiss()
    })
    await page.getByRole('button', { name: 'Reload', exact: true }).click()
    await expect.poll(() => asked).toHaveLength(1)
    expect(asked[0]).toContain('discards your local changes')
    await expect(title(page)).toHaveValue('שינוי')
    await expect(page.getByRole('alert')).toContainText('This board changed elsewhere')
  })

  test('a save in one tab does not remove the unsaved edits of a tab in conflict', async ({ page, context }) => {
    const row = board(1, 4)
    await edit(page, row) // tab A
    const b = await context.newPage()
    await edit(b, row, { patch: () => ({ body: [] }) })
    await title(page).fill('מ-א')
    await expect(page.getByRole('status').first()).toHaveText('Saved')
    await title(b).fill('מ-ב')
    await expect(b.getByRole('alert')).toContainText('This board changed elsewhere')
    await title(page).fill('מ-א שוב')
    await expect(page.getByRole('status').first()).toHaveText('Saved')
    await b.reload()
    await restoreButton(b).click()
    await expect(title(b)).toHaveValue('מ-ב')
  })

  test('with no browser copy possible, an unsaved edit says so and leaving asks first', async ({ page }) => {
    await page.addInitScript(() => {
      const set = Storage.prototype.setItem
      Storage.prototype.setItem = function (key, value) {
        if (key.startsWith('author:draft:')) throw new DOMException('full', 'QuotaExceededError')
        return set.call(this, key, value)
      }
    })
    const failing = () => ({ status: 503, body: { code: 'PGRST002', message: 'schema cache' } })
    await edit(page, board(1, 4), { patch: failing })
    await title(page).fill('שינוי')
    await expect(page.getByRole('status').first()).toContainText("can't keep a backup copy")
    const dialog = page.waitForEvent('dialog')
    await page.close({ runBeforeUnload: true })
    expect((await dialog).type()).toBe('beforeunload')
  })

  test('a reload inside the autosave delay offers the edit, with no "Saved" above it', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await edit(page, board(1, 4))
    await title(page).fill('שינוי')
    await page.reload()
    await expect(page.getByRole('group', { name: /unsaved edits/i })).toBeFocused()
    await expect(page.locator('.au-savestate')).toHaveCount(0)
    await restoreButton(page).click()
    await expect(title(page)).toHaveValue('שינוי')
    await expect(page.locator('.au-savestate')).toHaveText('Saved')
  })

  test('leaving the page asks during the autosave delay', async ({ page }) => {
    await edit(page, board(1, 4))
    await title(page).fill('שינוי')
    expect(await leaveIsGuarded(page)).toBe(true)
  })

  test('leaving the page asks while a clue is pending, even once saved', async ({ page }) => {
    await edit(page, board(1, 4, [{ clueCellPos: { r: 0, c: 0 }, path: run(0, 1, 3) }]))
    await page.getByRole('button', { name: /^Clue 1 of 1/ }).click()
    await page.getByPlaceholder('clue', { exact: true }).fill('כוכב יום')
    await expect(page.locator('.au-savestate')).toHaveText('Saved')
    expect(await leaveIsGuarded(page)).toBe(true)
  })

  test('leaving the page after a clean save does not ask', async ({ page }) => {
    const patches = await edit(page, board(1, 4))
    await title(page).fill('שינוי')
    await expect.poll(() => patches().length).toBe(1)
    await expect(page.locator('.au-savestate')).toHaveText('Saved')
    expect(await leaveIsGuarded(page)).toBe(false)
  })

  test('hiding the page sends the edit without waiting for the delay', async ({ page }) => {
    await page.clock.install()
    const patches = await edit(page, board(1, 4))
    await page.clock.pauseAt(Date.now() + 60_000) // the debounce can no longer run out
    await title(page).fill('שינוי')
    await page.evaluate(() => {
      Object.defineProperty(globalThis.document, 'visibilityState', { value: 'hidden', configurable: true })
      globalThis.document.dispatchEvent(new Event('visibilitychange'))
    })
    await expect.poll(() => patches().map((p) => p.body.title)).toEqual(['שינוי'])
  })

  test('a save that the row already holds is not a conflict', async ({ page }) => {
    // The page's earlier save lands after the row was read: the next one matches no row, though the row holds it.
    const server = board(1, 4)
    const patch = (req) => {
      Object.assign(server, JSON.parse(req.postData()), { updated_at: '2026-01-02T00:00:00Z' })
      return { body: [] }
    }
    const patches = await edit(page, server, { patch })
    await title(page).fill('שינוי')
    await expect.poll(() => patches().length).toBe(1)
    await expect(page.locator('.au-savestate')).toHaveText('Saved')
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  test('a copy on an older save that the row already holds is restored without a conflict', async ({ page }) => {
    const path = run(0, 1, 3)
    const row = board(1, 4, [{ clueCellPos: { r: 0, c: 0 }, path }])
    // The save reached the server, its reply did not: only the pending text is missing from the row. `jsonb` also
    // returns keys in another order.
    const placement = { path: path.map(({ r, c }) => ({ c, r })), clueCellPos: { c: 0, r: 0 } }
    const copy = { ...row, placements: [{ ...placement, snapshot: { clue: 'כוכב יום', answer: '' } }] }
    await page.addInitScript(
      (value) => localStorage.setItem('author:draft:b1', value),
      JSON.stringify({ draft: copy, dirty: true, base: '2025-01-01T00:00:00Z' })
    )
    const patches = await edit(page, row)
    await restoreButton(page).click()
    await expect.poll(() => patches().length).toBe(1)
    await expect(page.locator('.au-savestate')).toHaveText('Saved')
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  test('the restore offer is brought into view after a reload that keeps the scroll position', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 659 })
    await edit(page, board(12, 12))
    await title(page).fill('שינוי')
    await page.evaluate(() => globalThis.scrollTo(0, globalThis.document.body.scrollHeight))
    await page.reload()
    const offer = page.getByRole('group', { name: /unsaved edits/i })
    await expect(offer).toBeFocused()
    await page.waitForLoadState('load')
    await page.waitForTimeout(500) // a late scroll restoration would move it away again
    await expect(offer).toBeInViewport({ ratio: 1 })
  })

  test('a board deleted elsewhere says so and offers no Reload or Overwrite', async ({ page }) => {
    let deleted = false
    const row = board(1, 4)
    const patches = await edit(page, row, {
      patch: () => {
        deleted = true
        return { body: [] }
      },
      list: (req) => ({
        body: deleted ? [] : req.headers().accept?.includes('vnd.pgrst.object') ? row : [row],
      }),
    })
    await title(page).fill('שינוי')
    await expect(page.getByRole('alert')).toContainText('deleted elsewhere')
    await expect(page.getByRole('button', { name: 'Overwrite' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Reload', exact: true })).toHaveCount(0)
    await expect(title(page)).toHaveValue('שינוי')
    expect(patches()).toHaveLength(1)
  })

  test('confirming Publish while saves are failing tries only once', async ({ page }) => {
    const failing = () => ({ status: 503, body: { code: 'PGRST002', message: 'schema cache' } })
    const patches = await edit(page, board(1, 4, linked), { patch: failing })
    const publish = page.getByRole('button', { name: 'Publish', exact: true })
    await publish.click()
    await title(page).fill('שינוי')
    await publish.click()
    await expect(publish).toBeDisabled() // the confirmation closed
    expect(patches()).toHaveLength(1)
  })

  test('a publish refused for a missing picture file says so and names the clue', async ({ page }) => {
    await edit(page, board(1, 4, linked))
    await page.route('**/rest/v1/rpc/publish_board', (route) =>
      route.request().method() === 'OPTIONS'
        ? route.fulfill({ status: 204, headers: CORS })
        : route.fulfill({
            status: 400,
            headers: CORS,
            contentType: 'application/json',
            body: JSON.stringify({ code: 'P0001', message: 'invalid board: picture-missing: p1' }),
          })
    )
    await page.getByRole('button', { name: 'Publish', exact: true }).click()
    await page.getByRole('button', { name: 'Publish', exact: true }).click()
    await expect(
      page.getByText(
        'The board was not published: a picture file is missing. Replace the picture, or switch the clue to text: Clue 1'
      )
    ).toBeVisible()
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

// The editor was left while the write was on its way: its result must not pull the user back.
for (const [what, status, start, stubs] of [
  [
    'Publish',
    'draft',
    async (page) => {
      await page.getByRole('button', { name: 'Publish', exact: true }).click()
      await page.getByRole('button', { name: 'Publish', exact: true }).click()
    },
    '**/rest/v1/rpc/publish_board',
  ],
  [
    'Edit a copy',
    'published',
    (page) => page.getByRole('button', { name: 'Edit a copy' }).click(),
    '**/rest/v1/boards*',
  ],
]) {
  test(`leaving the editor while ${what} is under way: the user stays where they went`, async ({ page }) => {
    await setLang(page, 'en')
    const snapshot = { clue: 'כוכב יום', answer: 'שמש', length: 3 }
    // Only a published row carries its text; a draft's comes from the bank.
    const linked = { id: 'p1', clueCellPos: { r: 0, c: 0 }, path: run(0, 1, 3), clueId: 'c9' }
    const placed = [status === 'draft' ? linked : { ...linked, snapshot }]
    await edit(page, board(1, 4, placed, { status, owner_id: TEST_USER.id }))
    const write = gate((route) =>
      route.fulfill({ status: 201, headers: CORS, contentType: 'application/json', body: '{"id":"late"}' })
    )
    await page.route(stubs, (route) => {
      const method = route.request().method()
      if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
      return method === 'POST' ? write.handler(route) : route.fallback()
    })
    await start(page)
    await write.asked
    await page.getByRole('link', { name: '← My boards' }).click()
    await expect(page.getByRole('region', { name: 'My boards' })).toBeVisible()
    const answered = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/rest/v1/'))
    write.release()
    await (await answered).finished()
    await page.waitForLoadState('networkidle')
    await expect(page).toHaveURL(/\/me\/boards$/)
  })
}

test('long clues shrink to fit their cells, clear of the path label, and are warned about', async ({ page }) => {
  await setLang(page, 'en')
  const long = 'הגדרה ארוכה מאוד על כוכב שמאיר את היום שלנו בחום'
  const at = (r, path) => ({ clueCellPos: { r, c: 0 }, path, clueId: 'c9' })
  await edit(page, board(8, 8, [at(0, run(0, 1, 3)), at(2, run(2, 1, 3)), at(2, [])]), {
    clues: [{ ...clue, clue: long }],
  })
  const clues = page.locator('.au-clue')
  await expect(clues).toHaveCount(3)
  // Every clue's text is inside its box, and above the label where there is one.
  const fits = () =>
    clues.evaluateAll((els) =>
      els.every((el) => {
        const text = el.querySelector('.au-clue__text') ?? el
        const label = el.querySelector('.au-clue__nopath')
        const bottom = label ? label.getBoundingClientRect().top : el.getBoundingClientRect().bottom
        return el.scrollHeight <= el.clientHeight + 1 && text.getBoundingClientRect().bottom <= bottom + 1
      })
    )
  await expect.poll(fits).toBe(true)
  await expect(page.getByText('may not fit in its cell').first()).toBeVisible()
})

test.describe('a save problem scrolled off screen, on a phone', () => {
  test.use({ viewport: { width: 360, height: 740 } })
  test.beforeEach(({ page }) => setLang(page, 'en'))

  const title = (page) => page.getByLabel('title', { exact: true })
  const bar = (page) => page.locator('.au-problem')
  const top = async (locator) => (await locator.boundingBox()).y
  // Puts the title field at the very top of the screen, with the warning far above it.
  async function scrollToTitle(page) {
    await title(page).focus()
    await title(page).evaluate((el) => globalThis.scrollBy(0, el.getBoundingClientRect().top - 4))
  }
  const rejected = { status: 400, body: { code: '23514', message: 'title check' } }
  const expired = { status: 401, body: { code: 'PGRST301', message: 'JWT expired' } }
  const down = { status: 503, body: { code: 'PGRST002', message: 'schema cache' } }

  for (const [name, reply, typed, text, button] of [
    ['a conflict', { body: [] }, 'x', 'Not saved: the board changed elsewhere', 'Overwrite'],
    ['a session refused', expired, 'x', 'Not saved: sign in again', 'Sign in'],
    ['a server error', down, 'x', 'Not saved yet'],
    ['a rejected save', rejected, 'x', 'Save rejected'],
    ['an empty title', rejected, '', 'Save rejected'],
  ]) {
    test(`${name} shows a bar that leads to the warning`, async ({ page }) => {
      await edit(page, board(12, 12), { patch: () => reply })
      await scrollToTitle(page)
      await expect(bar(page)).toHaveCount(0)
      await title(page).fill(typed)
      await expect(bar(page)).toContainText(text)
      await expect(bar(page)).toBeInViewport({ ratio: 1 })
      const show = bar(page).getByRole('button', { name: 'Show' })
      expect((await show.boundingBox()).height).toBeGreaterThanOrEqual(44)
      // the field being typed in is scrolled out from under the bar
      await expect
        .poll(async () => (await top(title(page))) - (await bar(page).boundingBox()).height)
        .toBeGreaterThan(-1)
      await expectAccessible(page)

      await show.click()
      const warning = page.locator('.au-editor__head :is(.au-banner, .au-savestate)')
      await expect(warning).toBeFocused()
      await expect(warning).toBeInViewport({ ratio: 1 })
      if (button) await expect(warning.getByRole('button', { name: button })).toBeInViewport()
      await expect(bar(page)).toHaveCount(0)
    })
  }

  test('the bar stays through a retry in flight and goes once a save is accepted', async ({ page }) => {
    const retry = gate(() => ({ body: [{ updated_at: '2026-01-02T00:00:00Z' }] }))
    let attempts = 0
    const patch = (req) => (++attempts === 1 ? down : retry.handler(req))
    await edit(page, board(12, 12), { patch })
    await scrollToTitle(page)
    await title(page).fill('x')
    await expect(bar(page)).toContainText('Not saved yet')
    await expect.poll(() => attempts, { timeout: 10_000 }).toBe(2)
    await expect(page.locator('.au-savestate')).toHaveText('Saving…')
    await expect(bar(page)).toContainText('Not saved yet')
    retry.release()
    await expect(bar(page)).toHaveCount(0)
  })

  test('a button clicked while half under the bar is still clicked', async ({ page }) => {
    await edit(page, board(12, 12), { patch: () => rejected })
    await title(page).fill('x')
    await expect(page.locator('.au-savestate')).toContainText('Save rejected')
    const toggle = page.getByRole('button', { name: 'Cells (block / open)', exact: true })
    // the warning above has just left the screen, and the button's lower edge is all that shows below the bar
    await toggle.evaluate((el) => globalThis.scrollBy(0, el.getBoundingClientRect().top - 14))
    await expect(bar(page)).toBeVisible()
    const box = await toggle.boundingBox()
    const covered = (await bar(page).boundingBox()).height
    expect(box.y).toBeLessThan(covered)
    expect(box.y + box.height).toBeGreaterThan(covered + 2)
    await page.mouse.click(box.x + box.width / 2, box.y + box.height - 2)
    await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  })
})

test('a clue too long for a small cell is cut with an ellipsis and shown whole in the form', async ({ page }) => {
  await setLang(page, 'en')
  await page.setViewportSize({ width: 393, height: 659 })
  const long = 'כוכב שמאיר את היום שלנו '.repeat(9).slice(0, 200).trim()
  const word = 'א'.repeat(60)
  const clues = [long, word].map((text, i) => ({ ...clue, id: `c${i}`, clue: text }))
  const at = (r, clueId) => ({ clueCellPos: { r, c: 0 }, path: run(r, 1, 3), clueId })
  // One clue alone, one very long word, and two sharing a cell.
  const placements = [at(0, 'c0'), at(1, 'c1'), at(2, 'c0'), { ...at(2, 'c0'), path: [] }]
  await edit(page, board(21, 21, placements), { clues })
  const texts = page.locator('.au-clue__text')
  await expect(texts).toHaveCount(4)
  // Each is clamped to whole lines, no wider than its half, at the floor size.
  const clamped = () =>
    texts.evaluateAll((els) =>
      els.every((el) => {
        const box = el.parentElement
        const style = el.ownerDocument.defaultView.getComputedStyle(box)
        return (
          el.hasAttribute('data-clamped') &&
          style.fontSize === '8px' &&
          el.getBoundingClientRect().width <= box.clientWidth &&
          el.scrollWidth <= el.clientWidth + 1
        )
      })
    )
  await expect.poll(clamped).toBe(true)
  await expect(page.getByText('may not fit in its cell').first()).toBeVisible()
  await page
    .getByRole('button', { name: /^Clue 1 of 1/ })
    .first()
    .click()
  await expect(page.locator('.au-fulltext')).toHaveText(long)
  await expect(page.getByRole('textbox', { name: 'Clue', exact: true })).toHaveValue(long)
})

test.describe('painting cells by drag', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('a mouse drag paints what it crosses but clues and paths; a click still toggles', async ({ page }) => {
    await setLang(page, 'en')
    const patches = await edit(page, board(2, 5, [{ clueCellPos: { r: 0, c: 1 }, path: run(0, 2, 1) }]))
    await page.getByRole('button', { name: 'Cells (block / open)' }).click()
    const roles = () =>
      patches()
        .at(-1)
        ?.body.cells[0].map((q) => q.role)
    const center = async (c) => {
      const { x, y, width, height } = await cell(page, 0, c).boundingBox()
      return [x + width / 2, y + height / 2]
    }
    // One move per cell given, so the cells between two of them are skipped as by a fast pointer.
    const drag = async (from, ...to) => {
      await page.mouse.move(...(await center(from)))
      await page.mouse.down()
      for (const c of to) await page.mouse.move(...(await center(c)))
      await page.mouse.up()
    }

    await drag(0, 4)
    await expect.poll(roles).toEqual(['block', 'open', 'open', 'block', 'block'])
    await drag(4, 0)
    await expect.poll(roles).toEqual(['open', 'open', 'open', 'open', 'open'])

    await cell(page, 0, 3).click()
    await expect.poll(roles).toEqual(['open', 'open', 'open', 'block', 'open'])
    await cell(page, 0, 3).click()
    await expect.poll(roles).toEqual(['open', 'open', 'open', 'open', 'open'])

    await drag(3, 4, 3)
    await expect.poll(roles).toEqual(['open', 'open', 'open', 'block', 'block'])
  })
})

test.describe('size fields on a phone', () => {
  test.use({ viewport: { width: 393, height: 659 }, hasTouch: true })
  test.beforeEach(({ page }) => setLang(page, 'en'))

  test('typing after a tap replaces the size, also on a second tap', async ({ page }) => {
    await edit(page, board(4, 4))
    const field = page.getByLabel('rows', { exact: true })
    await field.tap()
    await page.keyboard.type('20') // not fill, which replaces anyway
    await expect(field).toHaveValue('20') // before Enter or blur applies it
    await field.tap()
    await page.keyboard.type('7')
    await expect(field).toHaveValue('7')
  })
})

test.describe('zoom', () => {
  test.beforeEach(({ page }) => setLang(page, 'en'))
  const big = board(20, 20, [{ clueCellPos: { r: 10, c: 0 }, path: run(10, 1, 3), clueId: 'c9' }])
  const frame = (page) => page.locator('.au-gridframe')
  const button = (page, name) => page.getByRole('button', { name, exact: true })
  const cellWidth = async (page) => (await cell(page, 0, 0).boundingBox()).width
  // Nothing to scroll sideways in the grid's box, and the whole box is no taller than the screen.
  async function expectWholeBoard(page, height) {
    const scroll = page.locator('.au-gridscroll')
    expect(await scroll.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
    expect((await scroll.boundingBox()).height).toBeLessThanOrEqual(height)
  }

  test('on a phone: large is tappable, fit shows the whole board, and the level is kept', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 659 })
    await edit(page, big)
    await expect(frame(page)).toHaveAttribute('data-zoom', 'comfortable')
    expect(await cellWidth(page)).toBeLessThan(33)
    await cell(page, 10, 0).click()

    await button(page, 'Zoom in').click()
    await expect(frame(page)).toHaveAttribute('data-zoom', 'large')
    expect(await cellWidth(page)).toBeGreaterThanOrEqual(44)
    // The selected clue's cell is still on screen.
    await expect(cell(page, 10, 0)).toBeInViewport({ ratio: 1 })
    await cell(page, 10, 3).click()
    await expect(cell(page, 10, 3)).not.toHaveClass(/au-cell--path/)
    await cell(page, 10, 3).click()
    await expect(cell(page, 10, 3)).toHaveClass(/au-cell--path/)

    await button(page, 'Zoom out').click()
    await button(page, 'Zoom out').click()
    await expect(frame(page)).toHaveAttribute('data-zoom', 'fit')
    await expectWholeBoard(page, 659)
    await cell(page, 19, 19).click()
    await expect(page.locator('legend')).toHaveText('Clue 2')

    await page.reload()
    await expect(frame(page)).toHaveAttribute('data-zoom', 'fit')
    expect(await page.evaluate(() => localStorage.getItem('author:zoom:v1'))).toBe('fit')
  })

  test('at 768px the grid takes the width', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 })
    await edit(page, big)
    expect((await frame(page).boundingBox()).width).toBeGreaterThan(650)
  })

  test('on a phone on its side, fit shows the whole board', async ({ page }) => {
    await page.setViewportSize({ width: 852, height: 393 })
    await edit(page, big)
    await button(page, 'Zoom out').click()
    await expectWholeBoard(page, 393)
  })

  test('on a desktop cells grow by default, and a published board zooms too', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await edit(page, { ...big, status: 'published' })
    expect(await cellWidth(page)).toBeGreaterThanOrEqual(45)
    await button(page, 'Zoom in').click()
    expect(await cellWidth(page)).toBeGreaterThanOrEqual(64)
    await button(page, 'Reset zoom').click()
    await expect(frame(page)).toHaveAttribute('data-zoom', 'comfortable')
  })
})
