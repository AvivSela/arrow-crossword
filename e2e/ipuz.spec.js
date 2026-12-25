// Exporting a board from the editor to an ipuz file: what the file holds in each state, when Export is off,
// and the page at 320px with axe.

import { readFile } from 'node:fs/promises'
import { test, expect } from '@playwright/test'
import { parseIpuz } from '../src/ipuz.js'
import { CORS, fakeSignIn, gate, stubSupabase, TEST_USER } from './helpers/auth.js'
import { expectAccessible, setLang } from './helpers/a11y.js'
import { SUPABASE_URL } from './env.js'

const BUCKET_URL = `${SUPABASE_URL}/storage/v1/object/public/board-images/`
const PICTURE = '11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.webp'
// The rule of imageSrc in src/boardImages.js, which cannot be loaded under Node.
const imageSrc = (url) => {
  const name = url.startsWith(BUCKET_URL) ? url.slice(BUCKET_URL.length) : ''
  return /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(webp|jpg)$/.test(name) ? name : null
}
// A 1x1 PNG.
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
)

// 3 x 4: a picture clue, a text clue and one block.
const cells = Array.from({ length: 3 }, (_, r) =>
  Array.from({ length: 4 }, (_, c) => ({ role: r === 2 && c === 3 ? 'block' : 'open' }))
)
const pictureClue = {
  clueCellPos: { r: 0, c: 1 },
  pictureAt: { r: 0, c: 0 },
  path: [
    { r: 0, c: 2 },
    { r: 0, c: 3 },
  ],
  snapshot: { clue: 'מי בתמונה', answer: 'אב', image: PICTURE },
}
const textClue = {
  clueCellPos: { r: 2, c: 0 },
  path: [
    { r: 2, c: 1 },
    { r: 2, c: 2 },
  ],
  snapshot: { clue: 'כוכב יום', answer: 'שם' },
}
const published = {
  id: 'b1',
  owner_id: TEST_USER.id,
  title: 'תשבץ: לחג',
  description: 'תיאור',
  status: 'published',
  listed: false,
  rows: 3,
  cols: 4,
  cells,
  placements: [pictureClue, textClue].map((p, i) => ({ id: `p${i + 1}`, ...p })),
  updated_at: '2026-01-01T00:00:00Z',
}
// A draft keeps no text for a clue that is not in the bank.
const draft = {
  ...published,
  title: 'לוח',
  status: 'draft',
  placements: [{ clueCellPos: textClue.clueCellPos, path: textClue.path }],
}
// A browser copy with unsaved edits, so that a restore is offered. `base` is the save it was edited from.
const offerCopy = (page, base = draft.updated_at) =>
  page.addInitScript(
    (value) => localStorage.setItem('author:draft:b1', value),
    JSON.stringify({ draft: { ...draft, title: 'ישן', placements: [] }, dirty: true, base })
  )

async function open(page, row, { patch, list } = {}) {
  await fakeSignIn(page)
  await stubSupabase(page, {
    list: list ?? ((req) => ({ body: req.headers().accept?.includes('vnd.pgrst.object') ? row : [row] })),
    patch: patch ?? (() => ({ body: [{ updated_at: '2026-01-01T00:00:01Z' }] })),
    clues: { GET: () => ({ body: [] }) },
  })
  await page.route('**/storage/v1/object/public/board-images/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: PIXEL })
  )
  await page.goto('/author/b1')
  await expect(page.getByRole('grid')).toBeVisible()
}

async function download(page, button) {
  const [file] = await Promise.all([page.waitForEvent('download'), button.click()])
  const text = await readFile(await file.path(), 'utf8')
  const parsed = parseIpuz(text, { imageSrc })
  expect(parsed.error).toBeUndefined()
  expect(parsed.leftOut.pictures).toEqual([])
  return { name: file.suggestedFilename(), ...parsed }
}

for (const lang of ['he', 'en']) {
  const text = (he, en) => (lang === 'he' ? he : en)

  test.describe(lang, () => {
    test.beforeEach(({ page }) => setLang(page, lang))

    const exportButton = (page) => page.getByRole('button', { name: text('ייצוא לקובץ', 'Export to file') })
    const group = (page) => page.getByRole('group', { name: text('קובץ', 'File'), exact: true })
    const title = (page) => page.getByLabel(text('כותרת', 'title'), { exact: true })

    test('a published board is exported as it is on screen', async ({ page }) => {
      await open(page, published)
      await expect(group(page)).toContainText(text('הקובץ כולל את התשובות', 'The file includes the answers'))
      const file = await download(page, exportButton(page))
      expect(file.name).toBe('תשבץ לחג.ipuz')
      expect(file.draft).toEqual({
        title: published.title,
        description: 'תיאור',
        rows: 3,
        cols: 4,
        cells,
        placements: [pictureClue, textClue],
      })
      await expectAccessible(page)
    })

    test('after the board was deleted elsewhere, the file holds the unsaved edits', async ({ page }) => {
      let deleted = false
      await open(page, draft, {
        patch: () => {
          deleted = true
          return { body: [] }
        },
        list: (req) => ({
          body: deleted ? [] : req.headers().accept?.includes('vnd.pgrst.object') ? draft : [draft],
        }),
      })
      await title(page).fill('לפני המחיקה')
      await expect(page.getByRole('alert')).toContainText(
        text(
          'כדי לשמור אותם אפשר לבחור ב"ייצוא לקובץ" בהמשך הדף, ולייבא את הקובץ כלוח חדש.',
          'To keep them, use Export to file below, then import the file as a new board.'
        )
      )
      // Typed after the deletion, into a clue that is not in the bank.
      await page.locator('[data-cell="2-0"]').click()
      await page.getByRole('combobox', { name: text('הגדרה', 'Clue'), exact: true }).fill('הגדרה חדשה')
      const dialogs = []
      page.on('dialog', (d) => {
        dialogs.push(d.type())
        return d.dismiss()
      })
      const file = await download(page, exportButton(page))
      expect(dialogs).toEqual([])
      expect(file.name).toBe('לפני המחיקה.ipuz')
      expect(file.draft.title).toBe('לפני המחיקה')
      expect(file.draft.placements.map((p) => p.snapshot.clue)).toEqual(['הגדרה חדשה'])
      await expectAccessible(page)
    })

    test('a restore on offer turns Export off, and a restore onto an older save keeps it on', async ({ page }) => {
      await offerCopy(page, '2025-01-01T00:00:00Z')
      await open(page, draft)
      const button = exportButton(page)
      await expect(button).toHaveAttribute('aria-disabled', 'true')
      await expect(button).toHaveAccessibleDescription(
        text(
          'לפני הייצוא צריך לבחור אם לשחזר את השינויים שנמצאו.',
          'Before exporting, choose whether to restore the edits that were found.'
        )
      )
      let downloads = 0
      page.on('download', () => downloads++)
      await button.focus()
      await expect(button).toBeFocused()
      await page.keyboard.press('Enter')
      await button.click({ force: true }) // Playwright takes aria-disabled for disabled
      await expectAccessible(page)
      expect(downloads).toBe(0)

      await page.getByRole('button', { name: text('שחזור', 'Restore them') }).click()
      await expect(page.getByRole('alert')).toContainText(
        text(
          'כדי לשמור עותק של מה שעל המסך, אפשר קודם לבחור ב"ייצוא לקובץ" בהמשך הדף.',
          'To keep a copy of what is on screen, use Export to file below first.'
        )
      )
      await expect(button).toHaveAttribute('aria-disabled', 'false')
      await expect(button).toHaveAccessibleDescription('')
      expect((await download(page, button)).draft.title).toBe('ישן')
    })
  })
}

const exportButton = (page) => page.getByRole('button', { name: 'ייצוא לקובץ' })

test('a refused save does not stop the export, and a blank title gives board.ipuz', async ({ page }) => {
  await open(page, draft, { patch: () => ({ status: 400, body: { code: '23514', message: 'check' } }) })
  await page.getByLabel('כותרת', { exact: true }).fill('לא נשמר')
  await expect(page.locator('.au-savestate')).toContainText('השמירה נדחתה')
  expect((await download(page, exportButton(page))).draft.title).toBe('לא נשמר')

  await page.getByLabel('כותרת', { exact: true }).fill('')
  const file = await download(page, exportButton(page))
  expect(file.name).toBe('board.ipuz')
})

test('Export waits for a picture that is uploading', async ({ page }) => {
  await open(page, draft)
  const upload = gate(() => ({ Key: 'k' }))
  await page.route('**/storage/v1/object/board-images/**', async (route) => {
    if (route.request().method() !== 'POST') return route.fulfill({ status: 204, headers: CORS })
    return route.fulfill({ json: await upload.handler(), headers: CORS })
  })
  await page.locator('[data-cell="0-0"]').click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('group', { name: 'סוג ההגדרה' }).getByRole('button', { name: 'תמונה' }).click()
  await (await chooser).setFiles({ name: 'photo.png', mimeType: 'image/png', buffer: PIXEL })

  const button = exportButton(page)
  await expect(button).toHaveAttribute('aria-disabled', 'true')
  await expect(button).toHaveAccessibleDescription('התמונה עולה…')
  let downloads = 0
  page.on('download', () => downloads++)
  await button.click({ force: true })
  upload.release()
  await expect(button).toHaveAttribute('aria-disabled', 'false')
  expect(downloads).toBe(0)
})

test('a removed board can be exported', async ({ page }) => {
  await open(page, { ...published, status: 'removed' })
  expect((await download(page, exportButton(page))).draft.title).toBe(published.title)
})

test("another author's published board has no Export group", async ({ page }) => {
  await open(page, { ...published, owner_id: 'someone-else' })
  await expect(page.getByText('הרשת וההגדרות לקריאה בלבד')).toBeVisible()
  await expect(exportButton(page)).toHaveCount(0)
  await expect(page.getByRole('group', { name: 'קובץ', exact: true })).toHaveCount(0)
})
