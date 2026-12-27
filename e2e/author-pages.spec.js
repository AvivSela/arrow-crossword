// Every author page in both languages: it sits in the site frame, reads in the chosen language,
// passes axe and fits a 320px phone.

import { readFile } from 'node:fs/promises'
import { test, expect } from '@playwright/test'
import { fakeSignIn, stubSupabase } from './helpers/auth.js'
import { expectAccessible, setLang } from './helpers/a11y.js'

const DIR = { he: 'rtl', en: 'ltr' }
const failure = () => ({ status: 500, body: { message: 'stubbed failure' } })
const noRows = () => ({ status: 406, body: { code: 'PGRST116', message: 'no rows' } })
const noClues = { GET: () => ({ body: [] }) }

for (const lang of ['he', 'en']) {
  const text = (he, en) => (lang === 'he' ? he : en)

  test.describe(lang, () => {
    test.beforeEach(({ page }) => setLang(page, lang))

    async function expectFrame(page, heading) {
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading)
      await expect(page.locator('html')).toHaveAttribute('dir', DIR[lang])
      await expect(page.getByRole('banner')).toBeVisible()
      await expect(page.getByRole('contentinfo')).toBeAttached()
      await expect(page.getByRole('banner').getByRole('link', { name: text('שחקו עכשיו', 'Play now') })).toHaveCount(0)
      await expectAccessible(page)
    }

    test('sign-in screen', async ({ page }) => {
      await stubSupabase(page)
      await page.goto('/author/b1')
      await expectFrame(page, text('כדי לערוך לוחות צריך להתחבר.', 'Sign in to author boards.'))
      await expect(
        page.getByRole('main').getByRole('button', { name: text('התחברות עם Google', 'Sign in with Google') })
      ).toBeVisible()
      await expect(
        page.getByRole('main').getByRole('link', { name: text('חזרה לתשבצים', 'Back to puzzles') })
      ).toHaveAttribute('href', '/play')
    })

    // Signed in, with the given stubs, on the given page.
    async function open(page, path, stubs = {}) {
      await fakeSignIn(page)
      await stubSupabase(page, stubs)
      await page.goto(path)
    }

    test('my boards: empty, then the list, the new-board form and a delete confirmation', async ({ page }) => {
      const row = (over) => ({ title: 'לוח', rows: 5, cols: 5, updated_at: '2026-01-01T00:00:00Z', ...over })
      let boards = []
      await open(page, '/me/boards', { list: () => ({ body: boards }), likes: { GET: () => ({ body: [] }) } })
      await expect(page.getByRole('region', { name: text('הלוחות שלי', 'My boards') })).toBeVisible()
      await expect(page.locator('html')).toHaveAttribute('dir', DIR[lang])
      await expect(
        page.getByText(text('עדיין אין לוחות. אפשר ליצור את הראשון.', 'No boards yet. Create your first one.'))
      ).toBeVisible()
      await expectAccessible(page)

      boards = [
        row({ id: 'd', status: 'draft', title: 'טיוטה עם כותרת ארוכה מאוד מאוד מאוד מאוד' }),
        row({ id: 'p', status: 'published', listed: true, updated_at: new Date(Date.now() - 7200e3).toISOString() }),
      ]
      await page.reload()
      await expect(page.getByText(text('לפני שעתיים', '2 hours ago'))).toBeVisible()
      const newBoard = page.getByRole('button', { name: text('לוח חדש', 'New board') })
      await newBoard.click()
      await expect(page.getByLabel(text('כותרת', 'Title'))).toBeFocused()
      await page.getByRole('button', { name: text('יצירה', 'Create') }).click()
      await expect(page.getByRole('alert')).toHaveText(text('צריך להזין כותרת.', 'Enter a title.'))
      await expectAccessible(page)
      await page.getByRole('button', { name: text('ביטול', 'Cancel') }).click()
      await expect(newBoard).toBeFocused()

      const remove = page.getByRole('button', { name: text('מחיקה', 'Delete'), exact: true })
      await remove.click()
      const cancel = page.getByRole('button', { name: text('ביטול', 'Cancel') })
      await expect(cancel).toBeFocused()
      await expectAccessible(page)
      await cancel.click()
      await expect(remove).toBeFocused()
    })

    test('my clues: add form errors, search, editing and an archive confirmation', async ({ page }) => {
      const row = { id: 'c1', clue: 'עיר בירה עתיקה שיושבת בהרים', answer: 'ירושלים', length: 7, archived_at: null }
      await open(page, '/me/clues', { clues: { GET: () => ({ body: [row] }) }, likes: { GET: () => ({ body: [] }) } })
      await expect(page.getByRole('region', { name: text('ההגדרות שלי', 'My clues') })).toBeVisible()
      await expect(page.locator('html')).toHaveAttribute('dir', DIR[lang])
      await expect(page.getByText(text('7 אותיות', '7 letters'))).toBeVisible()

      await page.getByRole('button', { name: text('הוספה', 'Add'), exact: true }).click()
      await expect(page.getByRole('alert')).toHaveText(text('צריך להזין הגדרה.', 'Enter a clue.'))
      await expectAccessible(page)

      const edit = page.getByRole('button', { name: text('עריכה', 'Edit'), exact: true })
      await edit.click()
      await expect(page.getByLabel(text('עריכת ההגדרה', 'Edit clue'))).toBeFocused()
      await expectAccessible(page)
      await page.getByRole('button', { name: text('ביטול', 'Cancel') }).click()
      await expect(edit).toBeFocused()

      const archive = page.getByRole('button', { name: text('העברה לארכיון', 'Archive'), exact: true })
      await archive.click()
      await expectAccessible(page)
      await page.getByRole('button', { name: text('ביטול', 'Cancel') }).click()
      await expect(archive).toBeFocused()

      await page.getByLabel(text('חיפוש', 'Search')).fill('zzz')
      await expect(page.getByText(text('אין הגדרות מתאימות.', 'No clues match.'))).toBeVisible()
    })

    test('local editor (dev only): shared editor in the page language, its own controls in English', async ({
      page,
    }) => {
      await open(page, '/author/local')
      await expectFrame(page, text('עריכת לוח', 'Board editor'))
      await expect(page.getByRole('grid')).toBeVisible()
      await expect(page.getByLabel(text('מזהה', 'id'), { exact: true })).toBeEditable()
      await expect(page.getByRole('button', { name: 'Export JSON' }).locator('..')).toHaveAttribute('lang', 'en')
    })

    test('local editor: Export JSON downloads the board', async ({ page }) => {
      await open(page, '/author/local')
      const [file] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: 'Export JSON' }).click(),
      ])
      expect(file.suggestedFilename()).toBe('board-new.json')
      const saved = JSON.parse(await readFile(await file.path(), 'utf8'))
      expect(saved).toMatchObject({ id: 'board-new', rows: 4, cols: 4, placements: [] })
    })

    test('loading state', async ({ page }) => {
      await fakeSignIn(page)
      await stubSupabase(page)
      await page.route('**/rest/v1/boards*', () => {}) // never answers
      await page.goto('/me/boards')
      await expect(page.getByRole('status')).toHaveText(text('טוען…', 'Loading…'))
    })

    test('failed load: board', async ({ page }) => {
      await open(page, '/author/b1', { list: failure, clues: noClues })
      await expectFrame(page, text('לא הצלחנו לטעון את הלוח.', "Couldn't load the board."))
      await expect(page.getByRole('button', { name: text('ניסיון נוסף', 'Retry') })).toBeVisible()
      await expect(page.getByRole('main').getByRole('link')).toHaveAttribute('href', '/me/boards')
    })

    test('board not found', async ({ page }) => {
      await open(page, '/author/nope', { list: noRows, clues: noClues })
      await expectFrame(page, text('הלוח לא נמצא.', 'Board not found.'))
      await expect(page.getByRole('main').getByRole('link', { name: text('הלוחות שלי', 'My boards') })).toHaveAttribute(
        'href',
        '/me/boards'
      )
    })

    test('unknown author page', async ({ page }) => {
      await open(page, '/author/a/b')
      await expectFrame(page, text('הדף לא נמצא.', 'Page not found.'))
    })
  })
}

test('a board from two days ago is not called "yesterday"', async ({ page }) => {
  await setLang(page, 'en')
  await page.clock.setFixedTime(new Date('2026-03-04T22:00:00'))
  await fakeSignIn(page)
  const row = { id: 'd', title: 'לוח', status: 'draft', rows: 5, cols: 5, updated_at: '2026-03-02T23:30:00' }
  await stubSupabase(page, { list: () => ({ body: [row] }) })
  await page.goto('/me/boards')
  await expect(page.getByText('2 days ago')).toBeVisible()
})

test('the language toggle translates an author page', async ({ page }) => {
  await stubSupabase(page)
  await page.goto('/author/b1')
  await page.getByRole('button', { name: 'English' }).click()
  await expect(page.getByRole('main').getByRole('button', { name: 'Sign in with Google' })).toBeVisible()
})
