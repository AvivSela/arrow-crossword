// The board on the home page that visitors type in: local only, with the game's grid and cursor.

import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { stubSupabase } from './helpers/auth.js'
import { setLang } from './helpers/a11y.js'

const BOARDS = [{ id: 'b1', title: 'לוח בדיקה', rows: 4, cols: 4 }]

test.beforeEach(async ({ page }) => {
  await stubSupabase(page, { list: () => ({ body: BOARDS }) })
})

const board = (page) => page.locator('.lp-demo').getByRole('grid')
const clue = (page, text) => board(page).getByRole('button', { name: text })
const letters = (page) => board(page).locator('.sv-letter:not(.sv-letter--theirs)')

for (const [lang, hint] of [
  ['he', 'לחצו על משבצת או על הגדרה כדי להתחיל'],
  ['en', 'Tap a square or a clue to start'],
]) {
  test(`typing in the board writes letters and nothing else (${lang})`, async ({ page }) => {
    await setLang(page, lang)
    const writes = []
    const sockets = []
    page.on('request', (r) => !['GET', 'OPTIONS', 'HEAD'].includes(r.method()) && writes.push(r.url()))
    page.on('websocket', (ws) => /supabase|realtime/.test(ws.url()) && sockets.push(ws.url()))
    await page.goto('/')
    await expect(board(page)).toHaveCSS('direction', 'rtl')
    await expect(page.locator('.lp-demo__clue')).toHaveText(hint)
    // Nothing takes focus on load, so no keyboard opens.
    await expect(page.locator('body')).toBeFocused()

    await clue(page, 'חנות שכונתית קטנה').click()
    await expect(page.locator('.lp-demo__clue')).toHaveText('חנות שכונתית קטנה')
    await page.keyboard.type('מכו')
    await expect(letters(page)).toHaveText(['מ', 'כ', 'ו'])
    await page.keyboard.press('Backspace')
    await expect(letters(page)).toHaveText(['מ', 'כ'])
    await board(page).locator('#sv-cell-3-3').click()
    await page.keyboard.type('נ')
    await expect(letters(page)).toHaveText(['מ', 'כ', 'נ'])
    await page.waitForLoadState('networkidle')
    expect(writes).toEqual([])
    expect(sockets).toEqual([])
  })

  test(`axe: the home page with a letter typed (${lang})`, async ({ page }) => {
    await setLang(page, lang)
    await page.goto('/')
    await clue(page, 'טבעת או שרשרת').click()
    await page.keyboard.type('ת')
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
      .analyze()
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
  })
}

test('the squares no word uses have lines, as in a game', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.lp-demo .sv-cell--empty')).toHaveCount(10)
  await expect(page.locator('.lp-demo .sv-cell--block')).toHaveCount(0)
})

test('cells are labelled as in a game', async ({ page }) => {
  await page.goto('/')
  await expect(board(page)).toHaveAccessibleName('רשת התשבץ')
  await expect(board(page).locator('#sv-cell-1-1')).toHaveAttribute(
    'aria-label',
    'שורה 2, עמודה 2, ריקה, הגדרה: חנות שכונתית קטנה; מקום בדירה תחת השמיים'
  )
})

test('Tab leaves the board', async ({ page }) => {
  await page.goto('/')
  await clue(page, 'חנות שכונתית קטנה').click()
  await expect(page.locator('.lp-demo .sv-input')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'השהיית ההדגמה' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'פותחים תשחץ ומזמינים' })).toBeFocused()
})

for (const lang of ['he', 'en']) {
  test(`on a 390x844 phone the title, board and primary button show without scrolling (${lang})`, async ({ page }) => {
    await setLang(page, lang)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/')
    await expect(board(page)).toBeVisible()
    for (const part of [
      page.getByRole('heading', { level: 1 }),
      board(page),
      page.locator('.lp-hero__do .lp-cta').first(),
    ]) {
      await expect(part).toBeInViewport({ ratio: 1 })
    }
    // 44px cells to tap.
    expect((await board(page).locator('#sv-cell-1-1').boundingBox()).width).toBeGreaterThanOrEqual(44)
  })
}

test('the board arriving moves nothing on the page', async ({ page }) => {
  let release
  const held = new Promise((resolve) => (release = resolve))
  await page.route('**/landing/DemoBoard.jsx*', async (route) => {
    await held
    await route.continue()
  })
  await page.goto('/')
  const primary = page.getByRole('button', { name: 'פותחים תשחץ ומזמינים' })
  await expect(primary).toBeEnabled()
  // eslint-disable-next-line no-undef -- the callback runs in the browser
  await page.evaluate(() => document.fonts.ready.then(() => {}))
  const before = await primary.boundingBox()
  await expect(board(page)).toHaveCount(0)
  release()
  await expect(board(page)).toBeVisible()
  const after = await primary.boundingBox()
  expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(1)
})

test('the second player fills a word, and can be paused', async ({ page }) => {
  await page.clock.install()
  await page.goto('/')
  const theirs = board(page).locator('.sv-letter--theirs')
  await expect(board(page)).toBeVisible()
  await page.clock.runFor(4000)
  await expect(theirs).toHaveText(['נ', 'ח', 'ש'])
  const pause = page.getByRole('button', { name: 'השהיית ההדגמה' })
  await pause.click()
  await expect(pause).toHaveAttribute('aria-pressed', 'true')
  await page.clock.runFor(20000)
  await expect(theirs).toHaveText(['נ', 'ח', 'ש'])
})

test('with reduced motion the word is simply there', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expect(board(page).locator('.sv-letter--theirs')).toHaveText(['נ', 'ח', 'ש'])
  await expect(page.getByRole('button', { name: 'השהיית ההדגמה' })).toHaveCount(0)
})
