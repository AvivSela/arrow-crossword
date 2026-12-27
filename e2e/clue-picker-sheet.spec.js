// The clue picker on phones: a bottom sheet opened on demand.
import { test, expect } from '@playwright/test'
import { fakeSignIn, stubSupabase, TEST_USER } from './helpers/auth.js'
import { expectAccessible, setLang } from './helpers/a11y.js'

const open = { role: 'open' }
const path = [
  { r: 0, c: 1 },
  { r: 0, c: 2 },
  { r: 0, c: 3 },
]
const row = {
  id: 'b1',
  owner_id: TEST_USER.id,
  title: 'לוח',
  status: 'draft',
  listed: false,
  rows: 1,
  cols: 4,
  cells: [[open, open, open, open]],
  placements: [{ clueCellPos: { r: 0, c: 0 }, path }],
  updated_at: '2026-01-01T00:00:00Z',
}
const entry = (id, clue, answer) => ({ id, clue, answer, length: 3, archived_at: null, created_at: row.updated_at })
const bank = [entry('c9', 'כוכב יום', 'שמש'), entry('c8', 'מאור לילה', 'ירח')]

async function openEditor(page, lang = 'en', POST, clues = bank) {
  await setLang(page, lang)
  await page.setViewportSize({ width: 375, height: 740 })
  await fakeSignIn(page)
  const seen = await stubSupabase(page, {
    list: () => ({ body: row }),
    patch: () => ({ body: [{ updated_at: '2026-01-01T00:00:01Z' }] }),
    clues: { GET: () => ({ body: clues }), POST },
  })
  await page.goto('/author/b1')
  await expect(page.getByRole('grid')).toBeVisible()
  return seen
}

const cell = (page) => page.locator('[data-cell="0-0"]')
const sheet = (page) => page.getByRole('dialog')
const field = (page, name) => page.getByPlaceholder(name, { exact: true })

test('tapping an empty slot opens the sheet; a pick closes it and fills the fields', async ({ page }) => {
  await openEditor(page)
  await expect(sheet(page)).toHaveCount(0)
  await cell(page).click()
  await expect(sheet(page).getByRole('button', { name: 'Close' })).toBeFocused()
  const option = sheet(page).getByRole('option', { name: /כוכב יום/ })
  for (const row of await sheet(page).getByRole('option').all()) {
    expect((await row.boundingBox()).height).toBeGreaterThanOrEqual(44)
  }
  const box = await sheet(page).boundingBox()
  expect(box.y + box.height).toBeCloseTo(740, 0)
  expect(box.height).toBeLessThanOrEqual(740 * 0.75 + 1)
  await option.click()
  await expect(sheet(page)).toHaveCount(0)
  await expect(field(page, 'clue')).toHaveValue('כוכב יום')
  await expect(field(page, 'answer')).toHaveValue('שמש')
  await expect(cell(page)).toBeFocused()
})

test('the fields have no suggestions; the button opens the sheet and Esc closes it', async ({ page }) => {
  await openEditor(page)
  await cell(page).click()
  await page.keyboard.press('Escape')
  await expect(sheet(page)).toHaveCount(0)
  await expect(field(page, 'clue')).not.toHaveAttribute('role', 'combobox')
  await expect(page.getByRole('option')).toHaveCount(0)
  const button = page.getByRole('button', { name: 'Pick from my clues' })
  await button.click()
  const search = sheet(page).getByRole('combobox', { name: 'Search my clues' })
  await search.fill('כוכב')
  await search.press('Escape') // one press, even with text in the search box
  await expect(sheet(page)).toHaveCount(0)
  await expect(button).toBeFocused()
  await button.click()
  await expect(search).toHaveValue('')
})

test('the close button and the backdrop close the sheet; tapping the slot reopens it', async ({ page }) => {
  await openEditor(page)
  await cell(page).click()
  await sheet(page).getByRole('button', { name: 'Close' }).click()
  await expect(sheet(page)).toHaveCount(0)
  await cell(page).click()
  await page.mouse.click(180, 30) // the backdrop, above the sheet
  await expect(sheet(page)).toHaveCount(0)
})

test('the page behind the open sheet does not scroll', async ({ page }) => {
  // Enough clues for the list to scroll.
  const many = Array.from({ length: 20 }, (_, i) => entry(`m${i}`, `רמז ${i}`, 'שמש'))
  await openEditor(page, 'en', undefined, many)
  // eslint-disable-next-line no-undef -- the callback runs in the browser
  const scrollY = () => page.evaluate(() => window.scrollY)
  // eslint-disable-next-line no-undef -- the callback runs in the browser
  const toTop = () => page.evaluate(() => window.scrollTo(0, 0))
  const list = sheet(page).getByRole('listbox')
  const wheel = async (x, y) => {
    await page.mouse.move(x, y)
    await page.mouse.wheel(0, 4000)
  }
  await cell(page).click()
  await page.keyboard.press('Escape')
  await wheel(180, 30)
  await expect.poll(scrollY).toBeGreaterThan(0) // the page itself can scroll
  await toTop()

  const button = page.getByRole('button', { name: 'Pick from my clues' })
  await button.click()
  const before = await scrollY() // the click may have scrolled the button into view
  await wheel(180, 30) // the backdrop
  const box = await list.boundingBox()
  await wheel(box.x + box.width / 2, box.y + box.height / 2)
  await expect.poll(() => list.evaluate((el) => el.scrollTop + el.clientHeight - el.scrollHeight)).toBeGreaterThan(-1)
  await wheel(box.x + box.width / 2, box.y + box.height / 2) // past the end of the list
  // A wheel event scrolls on a later frame, so there is nothing to wait for.
  await page.waitForTimeout(300)
  expect(await scrollY()).toBe(before)

  await page.keyboard.press('Escape')
  await expect(button).toBeFocused()
  await toTop()
  await wheel(180, 30)
  await expect.poll(scrollY).toBeGreaterThan(0)
})

test('a pick does not save the text it replaces, even if focus then returns outside the form', async ({ page }) => {
  // The first save fails, so the typed pair is still pending at the pick.
  const seen = await openEditor(page, 'en', () => ({ status: 500, body: { message: 'boom' } }))
  const posts = () => seen.filter((r) => r.table === 'clue_bank' && r.method === 'POST').length
  await cell(page).click()
  await page.keyboard.press('Escape')
  await field(page, 'clue').fill('חצי')
  await field(page, 'answer').fill('שמח')
  await field(page, 'answer').press('Enter')
  await expect(page.getByRole('alert')).toBeVisible()
  await cell(page).focus()
  await expect.poll(posts).toBe(2) // leaving tries again
  // Clicked from script, so focus stays on the cell and the sheet hands it back there.
  await page.getByRole('button', { name: 'Pick from my clues' }).evaluate((button) => button.click())
  await sheet(page)
    .getByRole('option', { name: /כוכב יום/ })
    .click()
  await expect(cell(page)).toBeFocused()
  await expect(page.getByText('from bank')).toBeVisible()
  expect(posts()).toBe(2)
})

for (const [lang, name] of [
  ['he', /^הגדרה 1 מתוך 1/],
  ['en', /^Clue 1 of 1/],
]) {
  test(`the open sheet is accessible (${lang})`, async ({ page }) => {
    await openEditor(page, lang)
    await page.getByRole('button', { name }).click()
    await expect(sheet(page)).toBeVisible()
    await expectAccessible(page)
    await expect(sheet(page)).toBeVisible()
  })
}
