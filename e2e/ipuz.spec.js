// ipuz files. Exporting a board from the editor: what the file holds in each state and when Export is off.
// Previewing one on "My boards": nothing is written, one card at a time, focus, and refusals. Both at 320px with axe.
// Importing it: what is saved, what stays in the browser, and failures.

import { readFile } from 'node:fs/promises'
import { test, expect } from '@playwright/test'
import { parseIpuz, toIpuz } from '../src/ipuz.js'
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

// ---- Previewing a file on "My boards" ----

const fileOf = (name, over = {}) => ({
  name,
  mimeType: 'application/octet-stream',
  buffer: Buffer.from(
    JSON.stringify({ ...toIpuz(published, { imageUrl: (src) => BUCKET_URL + src }), title: 'Holiday', ...over })
  ),
})
const refused = { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not a puzzle') }

async function openBoards(page, stubs = {}) {
  await fakeSignIn(page)
  const seen = await stubSupabase(page, {
    list: () => ({ body: [published] }),
    likes: { GET: () => ({ body: [] }) },
    ...stubs,
  })
  await page.goto('/me/boards')
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(1)
  return seen
}

for (const lang of ['he', 'en']) {
  const text = (he, en) => (lang === 'he' ? he : en)

  test.describe(`preview (${lang})`, () => {
    test.beforeEach(({ page }) => setLang(page, lang))

    const button = (page, he, en) => page.getByRole('button', { name: text(he, en), exact: true })
    const importFile = (page) => button(page, 'ייבוא מקובץ', 'Import from file')
    const newBoard = (page) => button(page, 'לוח חדש', 'New board')
    const cancel = (page) => button(page, 'ביטול', 'Cancel')
    const card = (page) => page.getByRole('form', { name: text('ייבוא לוח', 'Import a board') })
    const title = (page) => page.getByLabel(text('כותרת', 'Title'), { exact: true })
    const notIpuz = text('זה לא קובץ ipuz תקין.', 'This is not a valid ipuz file.')

    async function choose(page, file) {
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), importFile(page).click()])
      await chooser.setFiles(file)
    }

    test('choosing a file only reads, and Cancel leaves the list as it was', async ({ page }) => {
      const seen = await openBoards(page)
      await expect(importFile(page)).toHaveAccessibleDescription(/ipuz/)
      await choose(page, fileOf('a.ipuz', { author: 'x' }))
      await expect(title(page)).toBeFocused()
      await expect(title(page)).toHaveValue('Holiday')
      await expect(card(page)).toContainText('3×4')
      await expect(card(page)).toContainText('author')
      await expect(card(page)).toHaveAccessibleDescription(/3×4/)
      await expectAccessible(page)
      await cancel(page).click()
      await expect(card(page)).toHaveCount(0)
      await expect(importFile(page)).toBeFocused()
      await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(1)
      expect(seen.filter((r) => r.method !== 'GET')).toEqual([])
    })

    test('a file without a title takes its name; the same file again, or another, replaces it', async ({ page }) => {
      await openBoards(page)
      const untitled = fileOf('חג שמח.ipuz', { title: '' })
      await choose(page, untitled)
      await expect(title(page)).toHaveValue('חג שמח')
      await title(page).fill('edited')
      await choose(page, untitled)
      await expect(title(page)).toHaveValue('חג שמח')
      await expect(title(page)).toBeFocused()
      await title(page).fill('edited')
      await choose(page, fileOf('b.ipuz'))
      await expect(title(page)).toHaveValue('Holiday')
      await expect(card(page)).toHaveCount(1)
    })

    test('a refusal leaves the page as it was, and the next action clears it', async ({ page }) => {
      await openBoards(page)
      const alert = page.getByRole('alert')
      await choose(page, refused)
      await expect(alert).toHaveText(notIpuz)
      await expect(card(page)).toHaveCount(0)
      await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(1)
      await expectAccessible(page)

      await choose(page, fileOf('a.ipuz'))
      await expect(alert).toHaveCount(0)
      // With a card open, it stays as it is.
      await title(page).fill('kept')
      await choose(page, refused)
      await expect(alert).toHaveText(notIpuz)
      await expect(title(page)).toHaveValue('kept')
      // A blank title stops the import; pressing Import still clears the refusal.
      await title(page).fill(' ')
      await button(page, 'ייבוא', 'Import').click()
      await expect(alert).toHaveText(text('צריך להזין כותרת.', 'Enter a title.'))

      await choose(page, refused)
      await cancel(page).click()
      await expect(alert).toHaveCount(0)

      await choose(page, refused)
      await expect(alert).toHaveText(notIpuz)
      await newBoard(page).click()
      await expect(alert).toHaveCount(0)

      await choose(page, refused)
      await expect(alert).toHaveText(notIpuz)
      await button(page, 'יצירה', 'Create').click()
      await expect(alert).toHaveText(text('צריך להזין כותרת.', 'Enter a title.'))
    })

    test('a file over 1 MB and one that cannot be read say so', async ({ page }) => {
      await page.addInitScript(() => {
        File.prototype.text = () => Promise.reject(new Error('gone'))
      })
      await openBoards(page)
      await choose(page, { ...refused, buffer: Buffer.alloc(1024 * 1024 + 1) })
      await expect(page.getByRole('alert')).toContainText(text('גדול מ־1MB', 'larger than 1 MB'))
      await choose(page, fileOf('a.ipuz'))
      await expect(page.getByRole('alert')).toContainText(
        text('לא הצלחנו לקרוא את הקובץ', 'The file could not be read')
      )
    })

    test('one card at a time, with focus on its title', async ({ page }) => {
      await openBoards(page)
      await newBoard(page).click()
      await title(page).fill('typed')
      await newBoard(page).click()
      await expect(title(page)).toBeFocused()
      await expect(title(page)).toHaveValue('typed')

      await choose(page, fileOf('a.ipuz'))
      await expect(button(page, 'יצירה', 'Create')).toHaveCount(0)
      await expect(title(page)).toBeFocused()

      await newBoard(page).click()
      await expect(card(page)).toHaveCount(0)
      await expect(title(page)).toBeFocused()
      await expect(title(page)).toHaveValue('')
      await cancel(page).click()
      await expect(newBoard(page)).toBeFocused()
    })

    test('while Create is saving, neither card can be opened; a failure releases both', async ({ page }) => {
      const write = gate(() => ({ status: 500, body: { message: 'stubbed failure' } }))
      await openBoards(page, { insert: write.handler })
      await newBoard(page).click()
      await title(page).fill('x')
      await button(page, 'יצירה', 'Create').click()
      await write.asked
      await expect(newBoard(page)).toBeDisabled()
      await expect(importFile(page)).toBeDisabled()
      write.release()
      await expect(page.getByRole('alert')).toContainText('stubbed failure')
      await expect(newBoard(page)).toBeEnabled()
      await expect(importFile(page)).toBeEnabled()
    })
  })
}

// ---- Importing the previewed file ----

const SAVED_AT = '2026-01-02T00:00:00Z'

// A clue bank and a boards table that keep what is written to them.
function importStubs({ rows = [published], insert } = {}) {
  const bank = []
  const boards = [...rows]
  const save = async (req) => {
    const reply = insert && (await insert(req))
    if (reply) return reply
    boards.push({ ...published, ...req.postDataJSON(), id: 'new1', status: 'draft', updated_at: SAVED_AT })
    return { status: 201, body: { id: 'new1', updated_at: SAVED_AT } }
  }
  return {
    list: (req) => {
      const one = req.headers().accept?.includes('vnd.pgrst.object')
      return { body: one ? boards.find((b) => req.url().includes(`id=eq.${b.id}`)) : boards }
    },
    insert: save,
    clues: {
      GET: () => ({ body: bank }),
      POST: (req) => {
        const created = req.postDataJSON().map((clue, i) => ({ ...clue, id: `c${bank.length + i + 1}` }))
        bank.push(...created)
        return { status: 201, body: created }
      },
    },
  }
}

const posts = (seen, table) => seen.filter((r) => r.method === 'POST' && r.table === table)
const chooseFile = async (page, file) => {
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'ייבוא מקובץ' }).click(),
  ])
  await chooser.setFiles(file)
}
const importCard = (page) => page.getByRole('form', { name: 'ייבוא לוח' })
const importButton = (page) => importCard(page).locator('button[type="submit"]')
const importTitle = (page) => importCard(page).getByLabel('כותרת', { exact: true })
/* global history -- the callbacks of page.evaluate run in the browser */
// The editor's notice of what an import left out.
const notice = (page) => page.locator('.au-editor__head [role="group"].au-banner')
const localCopy = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('author:draft:new1')))

test('importing saves the clues and a draft, and opens it', async ({ page }) => {
  const seen = await openBoards(page, importStubs())
  await chooseFile(page, fileOf('a.ipuz'))
  // A pasted direction mark, which the database refuses in a title, and a pasted tab.
  await importTitle(page).fill('Holi\u2067day\tfun')
  await importButton(page).click()
  await expect(page).toHaveURL(/\/author\/new1$/)
  await expect(page.getByRole('grid')).toBeVisible()

  expect(posts(seen, 'clue_bank').map((r) => r.body)).toEqual([[pictureClue.snapshot, textClue.snapshot]])
  const [inserted] = posts(seen, undefined)
  expect(inserted.body).toEqual({
    title: 'Holiday fun',
    description: 'תיאור',
    rows: 3,
    cols: 4,
    cells,
    placements: [
      { clueCellPos: pictureClue.clueCellPos, path: pictureClue.path, pictureAt: pictureClue.pictureAt, clueId: 'c1' },
      { clueCellPos: textClue.clueCellPos, path: textClue.path, clueId: 'c2' },
    ],
  })
  expect(await localCopy(page)).toBeNull()
  // Nothing was left out, so there is no notice; the editor has cleared what the import told it.
  await expect.poll(() => page.evaluate(() => history.state.usr)).toBeNull()
  await expect(notice(page)).toHaveCount(0)
})

test('clues that cannot go to the bank stay in the browser copy', async ({ page }) => {
  const spaced = {
    clueCellPos: { r: 1, c: 0 },
    path: [
      { r: 1, c: 1 },
      { r: 1, c: 2 },
    ],
    snapshot: { clue: '  ירח  ', answer: 'לב' },
  }
  const blank = { ...textClue, snapshot: { clue: '', answer: 'שם' } }
  const file = toIpuz(
    { ...published, placements: [pictureClue, spaced, blank] },
    { imageUrl: () => 'https://elsewhere.example.com/a.png' }
  )
  const seen = await openBoards(page, importStubs())
  await chooseFile(page, { ...fileOf('a.ipuz'), buffer: Buffer.from(JSON.stringify(file)) })
  await importButton(page).click()
  await expect(page).toHaveURL(/\/author\/new1$/)

  expect(posts(seen, 'clue_bank').map((r) => r.body)).toEqual([[{ clue: 'ירח', answer: 'לב' }]])
  const [inserted] = posts(seen, undefined)
  expect(inserted.body.placements.map((p) => p.clueId)).toEqual([undefined, 'c1', undefined])

  const copy = await localCopy(page)
  expect(copy).toMatchObject({ dirty: true, base: SAVED_AT, draft: { id: 'new1' } })
  expect(copy.draft.placements.map((p) => p.snapshot.clue)).toEqual(['מי בתמונה', 'ירח', ''])
  await expect(notice(page)).toHaveAccessibleName('לא יובאה התמונה של הגדרה 1.')
  await expect.poll(() => page.evaluate(() => history.state.usr)).toBeNull()
})

test('a blank title and a full list of boards write nothing', async ({ page }) => {
  const rows = Array.from({ length: 50 }, (_, i) => ({ ...published, id: `b${i + 1}` }))
  await fakeSignIn(page)
  const seen = await stubSupabase(page, { ...importStubs({ rows }), likes: { GET: () => ({ body: [] }) } })
  await page.goto('/me/boards')
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(50)
  await chooseFile(page, fileOf('a.ipuz'))

  await importTitle(page).fill('  ')
  await importTitle(page).press('Enter')
  await expect(page.getByRole('alert')).toHaveText('צריך להזין כותרת.')

  await importTitle(page).fill('x')
  await importButton(page).click()
  await expect(page.getByRole('alert')).toContainText('50 לוחות')
  expect(seen.filter((r) => r.method !== 'GET')).toEqual([])
})

test('a failed insert keeps the card, and a second try reuses the clues', async ({ page }) => {
  let failed = false
  const insert = () => {
    if (failed) return null
    failed = true
    return { status: 500, body: { message: 'stubbed failure' } }
  }
  const seen = await openBoards(page, importStubs({ insert }))
  await chooseFile(page, fileOf('a.ipuz'))
  await importTitle(page).fill('kept')
  await importButton(page).click()
  await expect(page.getByRole('alert')).toContainText('stubbed failure')
  await expect(importTitle(page)).toHaveValue('kept')
  await expect(importTitle(page)).toBeEnabled()
  await expectAccessible(page)

  await importButton(page).click()
  await expect(page).toHaveURL(/\/author\/new1$/)
  expect(posts(seen, 'clue_bank')).toHaveLength(1)
  expect(posts(seen, undefined).map((r) => r.body.title)).toEqual(['kept', 'kept'])
})

// Whether leaving the page now would ask first.
const leaveIsGuarded = (page) =>
  page.evaluate(() => {
    const event = new Event('beforeunload', { cancelable: true })
    // eslint-disable-next-line no-undef -- runs in the browser
    window.dispatchEvent(event)
    return event.defaultPrevented
  })

test('while importing, the card is locked and leaving asks first', async ({ page }) => {
  const write = gate(() => ({ status: 500, body: { message: 'stubbed failure' } }))
  const seen = await openBoards(page, importStubs({ insert: write.handler }))
  await chooseFile(page, fileOf('a.ipuz'))
  expect(await leaveIsGuarded(page)).toBe(false)
  await importTitle(page).press('Enter')
  await write.asked

  await expect(importButton(page)).toHaveText('מייבא…')
  await expect(importButton(page)).toHaveAttribute('aria-disabled', 'true')
  await expect(importButton(page)).toBeFocused()
  await expect(importTitle(page)).toBeDisabled()
  await expect(importCard(page).getByRole('button', { name: 'ביטול' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'לוח חדש' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'ייבוא מקובץ' })).toBeDisabled()
  await importButton(page).click({ force: true }) // Playwright takes aria-disabled for disabled
  expect(await leaveIsGuarded(page)).toBe(true)
  await expectAccessible(page)

  write.release()
  await expect(page.getByRole('alert')).toContainText('stubbed failure')
  await expect(importButton(page)).toBeFocused()
  expect(await leaveIsGuarded(page)).toBe(false)
  expect(posts(seen, undefined)).toHaveLength(1)
})

test('leaving "My boards" during an import does not open the editor', async ({ page }) => {
  const write = gate(() => null) // then saved as usual
  await openBoards(page, importStubs({ insert: write.handler }))
  await chooseFile(page, fileOf('a.ipuz'))
  await importButton(page).click()
  await write.asked
  await page.getByRole('main').getByRole('link', { name: 'ההגדרות שלי', exact: true }).click()
  await expect(page).toHaveURL(/\/me\/clues$/)

  const saved = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/rest/v1/boards'))
  write.release()
  await saved
  await page.goBack()
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(2)
  await expect(page).toHaveURL(/\/me\/boards$/)
})

// ---- Opening the imported board ----

// A file whose pictures are elsewhere, so they are left out and their clues cannot go to the bank.
function fileWithout(pictures) {
  const second = { ...textClue, pictureAt: { r: 1, c: 0 }, snapshot: { ...textClue.snapshot, image: PICTURE } }
  const placements = [pictureClue, pictures > 1 ? second : textClue]
  const file = toIpuz({ ...published, placements }, { imageUrl: () => 'https://elsewhere.example.com/a.png' })
  return { ...fileOf('a.ipuz'), buffer: Buffer.from(JSON.stringify(file)) }
}
const patches = (seen) => seen.filter((r) => r.method === 'PATCH')
const restoreOffer = (page) => page.getByRole('button', { name: 'שחזור' })

async function importFile(page, file) {
  await chooseFile(page, file)
  await importButton(page).click()
  await expect(page).toHaveURL(/\/author\/new1$/)
  await expect(page.getByRole('grid')).toBeVisible()
}

test('the imported board opens with its unfinished clues; after a refresh they are offered', async ({ page }) => {
  const seen = await openBoards(page, importStubs())
  await importFile(page, fileWithout(1))
  await expect(page.locator('[data-cell="0-1"]')).toContainText(pictureClue.snapshot.clue)
  await expect(restoreOffer(page)).toHaveCount(0)
  await expect(page.locator('.au-savestate')).toHaveText('נשמר')
  await page.waitForTimeout(2000) // longer than the autosave delay
  expect(patches(seen)).toEqual([])
  // Nor does an edit elsewhere turn the missing picture's description into a clue.
  const saved = posts(seen, 'clue_bank').length
  await page.getByLabel('כותרת', { exact: true }).fill('אחר')
  await expect.poll(() => patches(seen).length).toBe(1)
  expect(posts(seen, 'clue_bank')).toHaveLength(saved)

  await page.reload()
  await expect(restoreOffer(page)).toBeVisible()
  await expect(notice(page)).toHaveCount(0)
  await expect(page.locator('[data-cell="0-1"]')).not.toContainText(pictureClue.snapshot.clue)
})

test('a copy of another save than the row is offered, not applied', async ({ page }) => {
  // The row is stored with SAVED_AT, and the insert answers with another time.
  const stubs = importStubs()
  const insert = async (req) => {
    const reply = await stubs.insert(req)
    return { ...reply, body: { ...reply.body, updated_at: '2025-01-01T00:00:00Z' } }
  }
  await openBoards(page, { ...stubs, insert })
  await importFile(page, fileWithout(1))
  await expect(restoreOffer(page)).toBeVisible()
  await expect(page.locator('[data-cell="0-1"]')).not.toContainText(pictureClue.snapshot.clue)
})

test('when the browser cannot keep drafts, the notice says the text is lost', async ({ page }) => {
  await page.addInitScript(() => {
    const setItem = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('author:draft:')) throw new DOMException('full', 'QuotaExceededError')
      setItem.call(this, key, value)
    }
  })
  await openBoards(page, importStubs())
  await importFile(page, fileWithout(1))
  await expect(notice(page)).toContainText('הדפדפן לא הצליח לשמור את הנוסח')
  await expect(notice(page)).toContainText('לא יובאה התמונה של הגדרה 1.')
  await expect(page.locator('[data-cell="0-1"]')).not.toContainText(pictureClue.snapshot.clue)
  await expect(restoreOffer(page)).toHaveCount(0)
})

for (const lang of ['he', 'en']) {
  const text = (he, en) => (lang === 'he' ? he : en)

  test(`the notice names the clues, takes focus and is shown once (${lang})`, async ({ page }) => {
    await setLang(page, lang)
    await openBoards(page, importStubs())
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: text('ייבוא מקובץ', 'Import from file') }).click(),
    ])
    await chooser.setFiles(fileWithout(2))
    await page
      .getByRole('form', { name: text('ייבוא לוח', 'Import a board') })
      .locator('button[type="submit"]')
      .click()

    const list = new Intl.ListFormat(lang).format(['1', '2'])
    await expect(notice(page)).toHaveAccessibleName(
      text(`לא יובאו התמונות של הגדרות ${list}.`, `Pictures were left out of clues ${list}.`)
    )
    await expect(notice(page)).toBeFocused()
    await expect(page.getByRole('alert')).toHaveCount(0)
    await expectAccessible(page)

    await page.getByRole('button', { name: text('סגירת ההודעה', 'Dismiss') }).click()
    await expect(notice(page)).toHaveCount(0)
    await expect(page.getByRole('main').getByRole('link', { name: /הלוחות שלי|My boards/ })).toBeFocused()
    await page.reload()
    await expect(page.getByRole('grid')).toBeVisible()
    await expect(notice(page)).toHaveCount(0)
  })
}
