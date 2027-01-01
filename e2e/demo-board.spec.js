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

    await clue(page, 'עוף לילה חכם').click()
    await expect(page.locator('.lp-demo__clue')).toHaveText('עוף לילה חכם')
    await page.keyboard.type('ינש')
    await expect(letters(page)).toHaveText(['י', 'נ', 'ש'])
    await page.keyboard.press('Backspace')
    await expect(letters(page)).toHaveText(['י', 'נ'])
    await board(page).locator('#sv-cell-3-3').click()
    await page.keyboard.type('א')
    await expect(letters(page)).toHaveText(['י', 'נ', 'א'])
    await page.waitForLoadState('networkidle')
    expect(writes).toEqual([])
    expect(sockets).toEqual([])
  })

  test(`axe: the home page with a letter typed and the other player on a square (${lang})`, async ({ page }) => {
    await setLang(page, lang)
    await page.goto('/')
    // Held there: left to move, its badge is in the scan only sometimes.
    await page.locator('#sv-cell-2-2 .sv-peer').waitFor()
    await page.locator('.lp-demo__pause').click()
    await clue(page, 'החודש הראשון').click()
    await page.keyboard.type('י')
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
      .analyze()
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
  })
}

test('the squares no word uses have lines, as in a game', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.lp-demo .sv-cell--empty')).toHaveCount(3)
  await expect(page.locator('.lp-demo .sv-cell--block')).toHaveCount(0)
})

test('cells are labelled as in a game', async ({ page }) => {
  await page.goto('/')
  await expect(board(page)).toHaveAccessibleName('רשת התשבץ')
  await expect(board(page).locator('#sv-cell-1-4')).toHaveAttribute(
    'aria-label',
    'שורה 2, עמודה 5, ריקה, הגדרה: בן הנכד; עוף לילה חכם'
  )
})

test('Tab leaves the board', async ({ page }) => {
  await page.goto('/')
  await clue(page, 'עוף לילה חכם').click()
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
    expect((await board(page).locator('#sv-cell-1-4').boundingBox()).width).toBeGreaterThanOrEqual(44)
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
  await page.clock.runFor(5000)
  await expect(theirs).toHaveText(['ד', 'ר', 'ו', 'מ'])
  const pause = page.getByRole('button', { name: 'השהיית ההדגמה' })
  await pause.click()
  await expect(pause).toHaveAttribute('aria-pressed', 'true')
  await page.clock.runFor(20000)
  await expect(theirs).toHaveText(['ד', 'ר', 'ו', 'מ'])
})

test('with reduced motion the word is simply there', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expect(board(page).locator('.sv-letter--theirs')).toHaveText(['ד', 'ר', 'ו', 'מ'])
  await expect(page.getByRole('button', { name: 'השהיית ההדגמה' })).toHaveCount(0)
})
