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

async function openEditor(page, lang = 'en') {
  await setLang(page, lang)
  await page.setViewportSize({ width: 375, height: 740 })
  await fakeSignIn(page)
  await stubSupabase(page, {
    list: () => ({ body: row }),
    patch: () => ({ body: [{ updated_at: '2026-01-01T00:00:01Z' }] }),
    clues: { GET: () => ({ body: bank }) },
  })
  await page.goto('/author/b1')
  await expect(page.getByRole('grid')).toBeVisible()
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
