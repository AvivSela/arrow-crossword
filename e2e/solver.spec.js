import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { SID, session, stubRealtime, stubSessionServer, stubSolver } from './helpers/solver.js'
import { CORS } from './helpers/auth.js'

const URL = `/b/b1/s#${SID}`

test.beforeEach(async ({ page }) => {
  await stubSolver(page)
})

test('the game screen uses the site frame without the "Play now" button', async ({ page }) => {
  await page.goto(URL)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('לוח')
  await expect(page.getByRole('banner')).toBeVisible()
  await expect(page.getByRole('contentinfo')).toBeAttached()
  await expect(page.getByRole('banner').getByRole('link', { name: 'שחקו עכשיו' })).toHaveCount(0)
})

test('switching to English translates the controls, keeps the grid right-to-left and the letters', async ({ page }) => {
  await page.goto(URL)
  await page.getByRole('button', { name: 'כוכב יום' }).click()
  await page.keyboard.type('ש')
  await page.getByRole('button', { name: 'English' }).click()
  for (const name of ['Invite friends', 'Check', 'Reveal', 'Previous clue', 'Next clue']) {
    await expect(page.getByRole('button', { name })).toBeVisible()
  }
  await expect(page.locator('.sv-letter')).toHaveText('ש')
  await expect(page.locator('.sv-grid')).toHaveCSS('direction', 'rtl')
  await page.getByRole('button', { name: 'Menu' }).click()
  await expect(page.getByRole('link', { name: 'Back to puzzles' })).toBeVisible()
})

test('invite announces that the link was copied', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-write'])
  await page.goto(URL)
  const status = page.locator('.sv-toolbar [aria-live]')
  await expect(status).toBeEmpty()
  await page.getByRole('button', { name: 'הזמינו חברים' }).click()
  await expect(status).toHaveText("הקישור הועתק, הדביקו בצ'אט")
})

test('invite shows the link to copy by hand when the clipboard refuses', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error('blocked'))
  })
  await page.goto(URL)
  await page.getByRole('button', { name: 'הזמינו חברים' }).click()
  const field = page.getByRole('textbox', { name: 'לא הצלחנו להעתיק. העתיקו את הקישור מכאן:' })
  await expect(field).toHaveValue(page.url())
  await field.click()
  expect(await field.evaluate((el) => el.value.slice(el.selectionStart, el.selectionEnd))).toBe(page.url())
  const { violations } = await new AxeBuilder({ page }).include('.sv-toolbar').analyze()
  expect(violations).toEqual([])
})

for (const lang of ['he', 'en']) {
  // The hidden input has to stay on the cursor cell, or the phone keyboard scrolls to the wrong place.
  test(`the hidden input sits on the cursor cell (${lang})`, async ({ page }) => {
    await page.addInitScript((l) => localStorage.setItem('landing:lang', l), lang)
    await page.goto(URL)
    await page.locator('.sv-grid .sv-cell').nth(3).click()
    const cell = await page.locator('.is-cursor').boundingBox()
    const input = await page.locator('.sv-input').boundingBox()
    expect(Math.abs(cell.x - input.x)).toBeLessThanOrEqual(1)
    expect(Math.abs(cell.y - input.y)).toBeLessThanOrEqual(1)
  })

  test(`the answer field's label is in the page language, on a Hebrew board (${lang})`, async ({ page }) => {
    await page.addInitScript((l) => localStorage.setItem('landing:lang', l), lang)
    await page.goto(URL)
    await expect(page.locator('.sv-input')).toHaveAttribute('lang', lang)
    await expect(page.locator('.sv-scroll')).toHaveAttribute('lang', 'he')
  })

  test(`axe: game screen (${lang}) has no violations`, async ({ page }) => {
    await page.addInitScript((l) => localStorage.setItem('landing:lang', l), lang)
    await page.goto(URL)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
      .analyze()
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
  })

  test(`no horizontal scroll at 320px (${lang})`, async ({ page }) => {
    await page.addInitScript((l) => localStorage.setItem('landing:lang', l), lang)
    await page.setViewportSize({ width: 320, height: 700 })
    await page.goto(URL)
    await page.getByRole('button', { name: lang === 'he' ? 'תפריט' : 'Menu' }).click()
    const menu = await page.locator('.sv-dropdown').boundingBox()
    expect(menu.x).toBeGreaterThanOrEqual(0)
    expect(menu.x + menu.width).toBeLessThanOrEqual(320)
    // eslint-disable-next-line no-undef -- the callback runs in the browser
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })
}

// Focus stays in one input, so this live line is all a screen reader hears of the cursor's square.
test('the current square is announced: position in the word, letter, pencil', async ({ page }) => {
  const server = await stubSessionServer(page)
  await page.goto(URL)
  const square = page.locator('p[aria-live="polite"].lp-sr')
  await expect(square).toHaveText('')
  await page.getByRole('button', { name: 'כוכב יום' }).click()
  await expect(square).toHaveText('משבצת 1 מתוך 3, ריקה')
  await page.keyboard.type('ש')
  await expect(square).toHaveText('משבצת 2 מתוך 3, ריקה')
  await page.keyboard.press('ArrowRight') // screen-right is back towards the first column
  await expect(square).toHaveText('משבצת 1 מתוך 3, ש')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Alt+p')
  await page.keyboard.type('מ')
  await page.keyboard.press('ArrowRight')
  await expect(square).toHaveText('משבצת 2 מתוך 3, מ בעיפרון')
  server.friend({ rpc: 'set_cell', args: { p_key: '0,2', p_letter: 'ל' } })
  await expect(square).toHaveText('משבצת 2 מתוך 3, ל')
  await page.getByRole('button', { name: 'English' }).click()
  await expect(square).toHaveText('Square 2 of 3, ל')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'כוכב יום' }).click()
  await expect(square).toHaveText('Square 3 of 3, empty')
  await page.keyboard.type('ש')
  await expect(square).toHaveText('Square 3 of 3, ש, pencil')
})

test('Delete erases the letter in the current square and stays on it', async ({ page }) => {
  await page.goto(URL)
  await page.getByRole('button', { name: 'כוכב יום' }).click()
  await page.keyboard.type('שמ')
  const letters = page.locator('.sv-letter')
  const square = page.locator('p[aria-live="polite"].lp-sr')
  await page.keyboard.press('ArrowRight') // back onto the second letter
  await page.keyboard.press('Delete')
  await expect(letters).toHaveText(['ש'])
  await expect(square).toHaveText('משבצת 2 מתוך 3, ריקה')
  await page.keyboard.press('Delete') // empty: nothing to erase, and no step back
  await expect(letters).toHaveText(['ש'])
  await expect(square).toHaveText('משבצת 2 מתוך 3, ריקה')
})

// A live region says nothing unless its content changes, and two words' squares can read the same.
test('a move to a square that reads the same is announced again', async ({ page }) => {
  await stubSessionServer(page, { size: { rows: 2, cols: 4 } })
  await page.goto(URL)
  const square = page.locator('p[aria-live="polite"].lp-sr')
  await page.getByRole('button', { name: 'שורה 1' }).click()
  await expect(square).toHaveText('משבצת 1 מתוך 3, ריקה')
  const before = await square.locator('span').elementHandle()
  await page.keyboard.press('Tab')
  await expect.poll(() => before.evaluate((node) => node.isConnected)).toBe(false)
  await expect(square).toHaveText('משבצת 1 מתוך 3, ריקה')
})

test('a rejected name is explained in the page language', async ({ page }) => {
  // A stored identity shows the name chip without waiting for presence.
  await page.addInitScript(
    (key) => localStorage.setItem(key, JSON.stringify({ name: '7', clientId: 'me' })),
    `player:${SID}`
  )
  await page.goto(URL)
  await page.getByRole('button', { name: 'השם שלי: 7, לחיצה לשינוי שם' }).click()
  await expect(page.getByText('עד 12 תווים: אותיות, ספרות ורווחים')).toBeVisible()
  await page.getByRole('textbox', { name: 'השם שלך' }).fill('!')
  await page.getByRole('button', { name: 'שמירה' }).click()
  await expect(page.getByRole('alert')).toHaveText('אותיות, ספרות ורווחים בלבד')
  await page.getByRole('button', { name: 'English' }).click()
  await expect(page.getByRole('alert')).toHaveText('Letters, digits and spaces only')
})

// A friend finishes the game once the page is open, which is when the dialog shows.
async function finishWhileOpen(page) {
  const server = await stubSessionServer(page)
  await page.goto(URL)
  await expect(page.locator('.sv-grid')).toBeVisible()
  server.friend({ rpc: 'mark_completed', args: {} })
}

test('the solved overlay is translated and its link looks like the other buttons', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('landing:lang', 'en'))
  await finishWhileOpen(page)
  const dialog = page.getByRole('dialog', { name: 'Solved!' })
  const ink = await dialog
    .getByRole('button', { name: 'View the board' })
    .evaluate((el) => el.computedStyleMap().get('color').toString())
  await expect(dialog.getByRole('link', { name: 'Back to puzzles' })).toHaveCSS('color', ink)
  await dialog.getByRole('button', { name: 'View the board' }).click()
  await expect(page.getByText('Solved! ✓')).toBeVisible()
})

// The first tap focuses the hidden input, and focusing scrolls to wherever the input is.
for (const target of ['answer square', 'clue']) {
  test(`the first tap on a far ${target} does not move the view`, async ({ page }) => {
    await stubSolver(page, { size: { rows: 20, cols: 15 } })
    await page.setViewportSize({ width: 360, height: 640 })
    await page.goto(URL)
    // Last row: its last square (far side and far down), or its clue.
    const cell =
      target === 'clue'
        ? page.getByRole('button', { name: 'שורה 20' })
        : page.locator('.sv-grid .sv-cell').nth(20 * 15 - 1)
    await cell.scrollIntoViewIfNeeded()
    const before = await cell.boundingBox()
    await cell.click()
    await expect(page.locator('.sv-input')).toBeFocused()
    await expect(page.locator('.is-cursor')).toBeInViewport()
    const after = await cell.boundingBox()
    expect(Math.abs(after.x - before.x)).toBeLessThanOrEqual(1)
    expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(1)
  })
}

test('an unknown session says so and offers a new game', async ({ page }) => {
  await stubSolver(page, { readSession: () => [] })
  await page.goto(URL)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('המשחק לא נמצא.')
  await expect(page.getByRole('button', { name: 'התחילו משחק חדש בתשבץ הזה' })).toBeVisible()
})

// An unknown id and a cut-off link show the same page.
for (const [lang, label, refusal, address] of [
  ['he', 'התחילו משחק חדש בתשבץ הזה', 'נסו שוב מאוחר יותר', URL],
  ['en', 'Start a new game on this board', 'Try again later', '/b/b1/s'],
]) {
  test(`"game not found" starts a new game and opens it, or says to try later (${lang})`, async ({ page }) => {
    await page.addInitScript((l) => localStorage.setItem('landing:lang', l), lang)
    let created = null
    let refuse = true
    await stubSolver(page, { readSession: () => (created ? [{ ...session, id: created }] : []) })
    await page.route('**/rest/v1/solver_sessions*', async (route) => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
      if (refuse) return route.fulfill({ status: 429, headers: CORS, body: '{}' })
      created = route.request().postDataJSON().id
      return route.fulfill({ status: 201, headers: CORS, body: '' })
    })
    await page.goto(address)
    const start = page.getByRole('button', { name: label })
    await start.click()
    await expect(page.getByRole('alert')).toContainText(refusal)
    refuse = false
    await start.click()
    await expect(page.locator('.sv-grid')).toBeVisible()
    expect(page.url()).toContain(`/b/b1/s#${created}`)
  })
}

test('the zoom level only changes the cell width, with no horizontal page scroll at 320px', async ({ page }) => {
  await stubSolver(page, { size: { rows: 20, cols: 20 } })
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto(URL)
  const frame = page.locator('.sv-frame')
  await expect(frame).toHaveAttribute('data-zoom', 'comfortable')
  const widthAt = async (level) => {
    await frame.evaluate((el, l) => el.setAttribute('data-zoom', l), level)
    return (await frame.boundingBox()).width
  }
  const fit = await widthAt('fit')
  const comfortable = await widthAt('comfortable')
  const large = await widthAt('large')
  expect(large).toBeGreaterThan(comfortable)
  expect(comfortable).toBeGreaterThanOrEqual(fit)
  await page.setViewportSize({ width: 320, height: 640 })
  // eslint-disable-next-line no-undef -- the callback runs in the browser
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})

test('on a 5x5 board each zoom step changes the grid, the smallest fits a laptop screen, and the level is kept', async ({
  page,
}) => {
  await stubSolver(page, { size: { rows: 5, cols: 5 } })
  await page.setViewportSize({ width: 1440, height: 849 })
  await page.goto(URL)
  const frame = page.locator('.sv-frame')
  const width = async () => Math.round((await frame.boundingBox()).width)
  const out = page.getByRole('button', { name: 'הקטנה' })
  const bigger = page.getByRole('button', { name: 'הגדלה' })
  const mid = await width()
  await out.click()
  const small = await width()
  expect(small).toBeLessThan(mid)
  expect((await frame.boundingBox()).height).toBeLessThan(849 - 200)
  await bigger.click()
  await bigger.click()
  expect(await width()).toBeGreaterThan(mid)
  await page.reload()
  await expect(frame).toHaveAttribute('data-zoom', 'large')
})

test('a block cell and a cell no word uses look the same', async ({ page }) => {
  // A clue and two answer cells, then a cell no word uses and a block.
  await page.route('**/rest/v1/boards*', (route) =>
    route.request().method() === 'OPTIONS'
      ? route.fallback()
      : route.fulfill({
          status: 200,
          headers: { ...CORS, 'content-type': 'application/json' },
          body: JSON.stringify({
            id: 'b1',
            title: 'לוח',
            status: 'published',
            rows: 1,
            cols: 5,
            cells: [[...Array(4).fill({ role: 'open' }), { role: 'block' }]],
            placements: [
              {
                id: 'p1',
                clueCellPos: { r: 0, c: 0 },
                path: [
                  { r: 0, c: 1 },
                  { r: 0, c: 2 },
                ],
                snapshot: { clue: 'כוכב יום', answer: 'שמ', length: 2 },
              },
            ],
          }),
        })
  )
  await page.goto(URL)
  // The unused cell and the block share one class, so one look.
  await expect(page.locator('.sv-cell--block')).toHaveCount(2)
})

for (const lang of ['he', 'en']) {
  test(`the zoom buttons step the level, stop at the ends and keep the keyboard open (${lang})`, async ({ page }) => {
    await page.addInitScript((l) => localStorage.setItem('landing:lang', l), lang)
    await stubSolver(page, { size: { rows: 20, cols: 20 } })
    await page.setViewportSize({ width: 320, height: 700 })
    await page.goto(URL)
    const name = (he, en) => (lang === 'he' ? he : en)
    const out = page.getByRole('button', { name: name('הקטנה', 'Zoom out') })
    const inn = page.getByRole('button', { name: name('הגדלה', 'Zoom in') })
    const reset = page.getByRole('button', { name: name('איפוס הגודל', 'Reset zoom') })
    const frame = page.locator('.sv-frame')
    await page.getByRole('button', { name: 'שורה 1', exact: true }).click()
    await expect(reset).toHaveAttribute('aria-disabled', 'true')
    await inn.click()
    await expect(frame).toHaveAttribute('data-zoom', 'large')
    await expect(inn).toHaveAttribute('aria-disabled', 'true')
    // The click must not take focus from the hidden input, or the phone keyboard closes.
    await expect(page.locator('.sv-input')).toBeFocused()
    await reset.click()
    await expect(frame).toHaveAttribute('data-zoom', 'comfortable')
    await out.click()
    await expect(frame).toHaveAttribute('data-zoom', 'fit')
    await expect(out).toHaveAttribute('aria-disabled', 'true')
    await expect(page.locator('.sv-input')).toBeFocused()
    const results = await new AxeBuilder({ page }).analyze()
    expect(results.violations).toEqual([])
    // eslint-disable-next-line no-undef -- the callback runs in the browser
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })
}

test('a zoom button that reaches its limit keeps keyboard focus', async ({ page }) => {
  await stubSolver(page, { size: { rows: 20, cols: 20 } })
  await page.goto(URL)
  const inn = page.getByRole('button', { name: 'הגדלה' })
  await inn.focus()
  await page.keyboard.press('Enter')
  await expect(inn).toHaveAttribute('aria-disabled', 'true')
  await page.keyboard.press('Enter')
  await expect(inn).toBeFocused()
  await expect(page.locator('.sv-frame')).toHaveAttribute('data-zoom', 'large')
})

test('the zoom level survives a reload, applies on any board, and a corrupt value gives comfortable', async ({
  page,
}) => {
  await stubSolver(page, { size: { rows: 20, cols: 20 } })
  await page.goto(URL)
  const frame = page.locator('.sv-frame')
  await page.getByRole('button', { name: 'הגדלה' }).click()
  await expect(frame).toHaveAttribute('data-zoom', 'large')
  await page.reload()
  await expect(frame).toHaveAttribute('data-zoom', 'large')
  await page.evaluate(() => localStorage.setItem('solver:zoom:v1', 'banana'))
  await page.reload()
  await expect(frame).toHaveAttribute('data-zoom', 'comfortable')
})

test('the solver still works when localStorage throws', async ({ page }) => {
  await page.addInitScript(() => {
    const boom = () => {
      throw new Error('blocked')
    }
    Storage.prototype.getItem = boom
    Storage.prototype.setItem = boom
  })
  await stubSolver(page, { size: { rows: 20, cols: 20 } })
  await page.goto(URL)
  const frame = page.locator('.sv-frame')
  await expect(frame).toHaveAttribute('data-zoom', 'comfortable')
  await page.getByRole('button', { name: 'הגדלה' }).click()
  await expect(frame).toHaveAttribute('data-zoom', 'large')
})

// The cursor cell must be inside the viewport and not under the sticky clue bar.
async function cursorVisible(page) {
  return page.evaluate(() => {
    /* eslint-disable no-undef -- runs in the browser */
    const c = document.querySelector('.is-cursor').getBoundingClientRect()
    const bar = document.querySelector('.sv-cluebar').getBoundingClientRect()
    return c.left >= 0 && c.right <= window.innerWidth && c.top >= bar.bottom - 1 && c.bottom <= window.innerHeight
    /* eslint-enable no-undef */
  })
}

test('a short viewport (keyboard open) keeps the cursor cell and the clue bar visible', async ({ page }) => {
  await stubSolver(page, { size: { rows: 20, cols: 15 } })
  await page.setViewportSize({ width: 360, height: 320 })
  await page.goto(URL)
  await page.getByRole('button', { name: 'שורה 1', exact: true }).click()
  await page.getByRole('button', { name: 'ההגדרה הקודמת' }).click()
  for (let i = 0; i < 6; i++) {
    await page.keyboard.type('א')
    await expect.poll(() => cursorVisible(page)).toBe(true)
  }
  const bar = await page.locator('.sv-cluebar').boundingBox()
  expect(bar.y).toBeGreaterThanOrEqual(0)
  expect(bar.y + bar.height).toBeLessThanOrEqual(320)
})

test.describe('typing on a phone makes room for the grid', () => {
  test.use({ hasTouch: true, isMobile: true })

  const barTop = async (page) => (await page.locator('.sv-cluebar').boundingBox()).y
  const check = (page) => page.getByRole('button', { name: 'בדיקה', exact: true })

  for (const [name, open, keyboard, size] of [
    ['portrait', { width: 412, height: 800 }, { width: 412, height: 450 }, { rows: 20, cols: 15 }],
    ['portrait, small board', { width: 412, height: 800 }, { width: 412, height: 450 }, { rows: 5, cols: 5 }],
    ['landscape', { width: 800, height: 700 }, { width: 800, height: 360 }, { rows: 20, cols: 15 }],
  ]) {
    test(`the clue bar goes to the top as one row (${name})`, async ({ page }) => {
      await stubSolver(page, { size })
      await page.setViewportSize(open)
      await page.goto(URL)
      await page.getByRole('button', { name: 'שורה 1', exact: true }).tap()
      await expect(page.locator('.sv-input')).toBeFocused()
      await expect(check(page)).toBeVisible()

      await page.setViewportSize(keyboard)
      await expect(check(page)).toBeHidden()
      await expect(page.locator('.sv-map')).toBeHidden()
      await expect.poll(async () => Math.round(await barTop(page))).toBe(8)
      await expect.poll(() => cursorVisible(page)).toBe(true)
      expect((await page.locator('.sv-cluebar').boundingBox()).height).toBeLessThan(72)

      await page.setViewportSize(open)
      await expect(check(page)).toBeVisible()
    })
  }
})

// iOS keeps the layout height and shrinks only the visual viewport: 341px leaves 132px in landscape.
test.describe('the keyboard in landscape', () => {
  test.use({ hasTouch: true, isMobile: true })

  for (const zoom of ['comfortable', 'large']) {
    test(`the cursor square is not behind the clue bar (${zoom})`, async ({ page }) => {
      await page.addInitScript((z) => localStorage.setItem('solver:zoom:v1', z), zoom)
      await stubSolver(page, { size: { rows: 12, cols: 8 } })
      await page.setViewportSize({ width: 852, height: 341 })
      await page.goto(URL)
      await page.getByRole('button', { name: 'שורה 4', exact: true }).tap()
      await expect(page.locator('.sv-input')).toBeFocused()
      await page.evaluate(() => {
        /* eslint-disable no-undef -- runs in the browser */
        Object.defineProperty(window.visualViewport, 'height', { configurable: true, get: () => 132 })
        window.visualViewport.dispatchEvent(new Event('resize'))
        /* eslint-enable no-undef */
      })
      // How much of the square is out of sight, under the bar or behind the keyboard.
      const hidden = () =>
        page.evaluate(() => {
          /* eslint-disable no-undef -- runs in the browser */
          const cell = document.querySelector('.is-cursor').getBoundingClientRect()
          const bar = document.querySelector('.sv-cluebar').getBoundingClientRect()
          return Math.max(0, bar.bottom - cell.top) + Math.max(0, cell.bottom - window.visualViewport.height)
          /* eslint-enable no-undef */
        })
      const size = (await page.locator('.is-cursor').boundingBox()).height
      // A 70px square fits whole. A 102px one cannot: what is cut stays clear of the letter, half the square.
      await expect.poll(hidden).toBeLessThan(zoom === 'large' ? size / 4 : 1)
      expect((await page.locator('.sv-cluebar').boundingBox()).height).toBeLessThanOrEqual(48)
      // Neither side of the square has room for the wrong-keyboard warning: it is shown whole all the same.
      await page.keyboard.type('a')
      const warning = page.locator('.sv-hanging-warn')
      await expect
        .poll(() =>
          warning.evaluate((el) => {
            const note = el.getBoundingClientRect()
            const box = el.parentElement.getBoundingClientRect()
            // eslint-disable-next-line no-undef -- runs in the browser
            return note.top >= 0 && note.bottom <= Math.min(box.bottom, window.visualViewport.height) + 1
          })
        )
        .toBe(true)
      for (const name of ['ההגדרה הקודמת', 'ההגדרה הבאה']) {
        expect((await page.getByRole('button', { name }).boundingBox()).height).toBeGreaterThanOrEqual(44)
      }
    })
  }
})

// The warning used to sit under the whole grid, below the screen.
for (const height of [839, 400]) {
  test(`the wrong-keyboard warning is on screen, clear of the cursor and the board stays put (${height}px)`, async ({
    page,
  }) => {
    await stubSolver(page, { size: { rows: 20, cols: 15 } })
    await page.setViewportSize({ width: 360, height })
    await page.goto(URL)
    await page.getByRole('button', { name: 'שורה 4', exact: true }).click()
    await expect.poll(() => cursorVisible(page)).toBe(true)
    await page.waitForTimeout(500) // let the smooth scrolling settle
    // The grid's place in the page, whatever the scroll.
    const gridTop = () =>
      page.evaluate(() => document.querySelector('.sv-grid').getBoundingClientRect().top + window.scrollY) // eslint-disable-line no-undef -- browser
    const before = await gridTop()
    await page.keyboard.type('a')
    const note = page.locator('[aria-live="polite"].sv-hanging')
    await expect(note).toContainText('המקלדת לא בעברית')
    await expect(note.locator('span')).toBeInViewport({ ratio: 1 })
    const [strip, cell] = await Promise.all(
      [note.locator('span'), page.locator('.sv-grid .is-cursor')].map((l) => l.boundingBox())
    )
    expect(strip.y >= cell.y + cell.height || strip.y + strip.height <= cell.y).toBe(true)
    expect(await gridTop()).toBe(before)
  })
}

for (const lang of ['he', 'en']) {
  for (const width of [360, 375]) {
    test(`pencil, zoom and the menu button are one row at ${width}px (${lang})`, async ({ page }) => {
      await page.addInitScript((l) => localStorage.setItem('landing:lang', l), lang)
      await page.setViewportSize({ width, height: 640 })
      await page.goto(URL)
      await expect(page.locator('.sv-grid')).toBeVisible()
      const buttons = page.locator('.sv-toolbar-row:has(.sv-zoom) button')
      const boxes = await Promise.all((await buttons.all()).map((b) => b.boundingBox()))
      expect(boxes).toHaveLength(5)
      expect(new Set(boxes.map((b) => Math.round(b.y))).size).toBe(1)
      for (const box of boxes) {
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
        expect(box.x).toBeGreaterThanOrEqual(0)
        expect(box.x + box.width).toBeLessThanOrEqual(width)
      }
    })
  }
}

for (const lang of ['he', 'en']) {
  test(`in landscape at least two rows of the grid are on the first screen (${lang})`, async ({ page }) => {
    await page.addInitScript((l) => localStorage.setItem('landing:lang', l), lang)
    await stubSolver(page, { size: { rows: 12, cols: 12 } })
    const server = await stubRealtime(page)
    await page.setViewportSize({ width: 852, height: 393 })
    await page.goto(URL)
    // My name chip and a friend's share the toolbar's row.
    await expect.poll(() => server.presence != null).toBe(true)
    server.presence({ friend: { metas: [{ phx_ref: '1', clientId: 'friend', name: 'דנה' }] } })
    await expect(page.locator('.sv-chip')).toHaveCount(2)
    await expect(page.getByTestId('overview-map')).toBeVisible() // part of the clue bar's height
    // The first cell of the third row: everything above it is two whole rows.
    const third = await page.locator('.sv-grid .sv-cell').nth(24).boundingBox()
    expect(third.y).toBeLessThanOrEqual(393)
    for (const button of await page.locator('.sv-page button.sv-btn, .lp-header button').all()) {
      const box = await button.boundingBox()
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
    }
  })
}

test('previous clue with nothing selected goes to the last clue', async ({ page }) => {
  await stubSolver(page, { size: { rows: 20, cols: 15 } })
  await page.goto(URL)
  await page.getByRole('button', { name: 'ההגדרה הקודמת' }).click()
  await expect(page.locator('.sv-cluebar-text [lang="he"]')).toHaveText('שורה 20')
})

test.describe('the view follows the cursor', () => {
  test.beforeEach(async ({ page }) => {
    await stubSolver(page, { size: { rows: 20, cols: 15 } })
    await page.setViewportSize({ width: 360, height: 640 })
    await page.goto(URL)
    await page.getByRole('button', { name: 'שורה 1', exact: true }).click()
  })

  test('typing through a word', async ({ page }) => {
    for (let i = 0; i < 14; i++) {
      await page.keyboard.type('א')
      await expect.poll(() => cursorVisible(page)).toBe(true)
    }
  })

  test('arrow keys, down and sideways', async ({ page }) => {
    for (let i = 0; i < 19; i++) {
      await page.keyboard.press('ArrowDown')
      await expect.poll(() => cursorVisible(page)).toBe(true)
    }
    for (let i = 0; i < 13; i++) {
      await page.keyboard.press('ArrowLeft') // screen-left is the next column
      await expect.poll(() => cursorVisible(page)).toBe(true)
    }
    for (let i = 0; i < 13; i++) {
      await page.keyboard.press('ArrowRight')
      await expect.poll(() => cursorVisible(page)).toBe(true)
    }
  })

  test('previous and next clue to a far word', async ({ page }) => {
    await page.getByRole('button', { name: 'ההגדרה הקודמת' }).click() // wraps to the last row
    await expect.poll(() => cursorVisible(page)).toBe(true)
    await page.getByRole('button', { name: 'ההגדרה הבאה' }).click()
    await expect.poll(() => cursorVisible(page)).toBe(true)
  })

  test('a tap after typing on the last square of a word does not move the view', async ({ page }) => {
    // 15 columns: the extra letters stay on the word's last square, so the position does not change.
    for (let i = 0; i < 16; i++) await page.keyboard.type('א')
    await page.waitForTimeout(500) // let the smooth scrolling settle
    // Scroll away by hand, then tap a square that sits at the edge of the view.
    // eslint-disable-next-line no-undef -- runs in the browser
    await page.evaluate(() => window.scrollTo({ top: 300, behavior: 'instant' }))
    const spot = () => page.evaluate(() => [window.scrollY, document.querySelector('.sv-scroll').scrollLeft]) // eslint-disable-line no-undef -- browser
    const before = await spot()
    const edge = await page.evaluate(() => {
      /* eslint-disable no-undef -- runs in the browser */
      const area = document.querySelector('.sv-scroll').getBoundingClientRect()
      const cells = [...document.querySelectorAll('.sv-grid .sv-cell')]
      return cells.findIndex((el) => {
        const r = el.getBoundingClientRect()
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
        return r.left >= area.left && r.left < area.left + r.width && r.top > 200 && el.contains(hit)
      })
      /* eslint-enable no-undef */
    })
    expect(edge).toBeGreaterThanOrEqual(0)
    const box = await page.locator('.sv-grid .sv-cell').nth(edge).boundingBox()
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await page.waitForTimeout(500)
    expect(await spot()).toEqual(before)
  })

  test('with reduced motion the move is immediate', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.getByRole('button', { name: 'ההגדרה הקודמת' }).click()
    await expect(page.locator('.sv-cluebar-text')).toContainText('שורה 20')
    expect(await cursorVisible(page)).toBe(true)
  })

  test('tapping a clue whose first empty square is off screen brings it into view', async ({ page }) => {
    // Scroll to the far (left) side of the grid, then tap a clue through the DOM: it sits out of view.
    // eslint-disable-next-line no-undef -- runs in the browser
    await page.evaluate(() => document.querySelector('.sv-scroll').scrollBy({ left: -2000, behavior: 'instant' }))
    await page.getByRole('button', { name: 'שורה 3', exact: true }).dispatchEvent('click')
    await expect.poll(() => cursorVisible(page)).toBe(true)
  })

  test('only a keyboard opening brings the cursor back; the URL bar and page zoom leave the view alone', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.getByRole('button', { name: 'שורה 1', exact: true }).click()
    // eslint-disable-next-line no-undef -- runs in the browser
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    const resize = (scale, shrink) =>
      page.evaluate(
        ([s, d]) => {
          /* eslint-disable no-undef -- runs in the browser */
          const vv = window.visualViewport
          const height = vv.height - d
          Object.defineProperty(vv, 'scale', { configurable: true, get: () => s })
          Object.defineProperty(vv, 'height', { configurable: true, get: () => height })
          vv.dispatchEvent(new Event('resize'))
          /* eslint-enable no-undef */
        },
        [scale, shrink]
      )
    expect(await cursorVisible(page)).toBe(false)
    await resize(2, 200) // a new scale: a page zoom
    expect(await cursorVisible(page)).toBe(false)
    await resize(2, 60) // a URL bar
    await resize(2, -60)
    await resize(2, -100) // the keyboard closing
    expect(await cursorVisible(page)).toBe(false)
    await resize(2, 200)
    await expect.poll(() => cursorVisible(page)).toBe(true)
  })

  test('a remote update does not move the view', async ({ page }) => {
    let row = session
    await stubSolver(page, { size: { rows: 20, cols: 15 }, readSession: () => [row] })
    const server = await stubRealtime(page)
    await page.reload()
    await page.getByRole('button', { name: 'שורה 1', exact: true }).click()
    await page.keyboard.press('ArrowDown')
    await page.waitForTimeout(500)
    const spot = () => page.evaluate(() => [window.scrollY, document.querySelector('.sv-scroll').scrollLeft]) // eslint-disable-line no-undef -- browser
    const before = await spot()
    await expect.poll(() => !!server.push).toBe(true)
    row = { ...session, filled_cells: { '19,14': 'א' }, revision: 1 }
    server.push(row)
    await expect(page.locator('.sv-grid .sv-cell').nth(20 * 15 - 1)).toContainText('א')
    await page.waitForTimeout(500)
    expect(await spot()).toEqual(before)
  })
})

test('the overview map shows only when the board overflows, follows the view and jumps on a tap', async ({ page }) => {
  await stubSolver(page, { size: { rows: 20, cols: 15 } })
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto(URL)
  const map = page.getByTestId('overview-map')
  const view = map.locator('.sv-map-view')
  await expect(map).toBeVisible()
  await expect(map).toHaveAttribute('aria-hidden', 'true')
  // Relative to the map: its sticky bar moves when the page scrolls.
  const offset = async () => {
    const [v, m] = await Promise.all([view.boundingBox(), map.boundingBox()])
    return { x: v.x - m.x, y: v.y - m.y }
  }
  const before = await offset()
  // A tap near the bottom-left corner (the far corner of the right-to-left grid) brings the last cell into view.
  const box = await map.boundingBox()
  await page.mouse.click(box.x + 2, box.y + box.height - 2)
  const last = page.locator('.sv-grid .sv-cell').nth(20 * 15 - 1)
  await expect
    .poll(async () => {
      const r = await last.boundingBox()
      return r.x >= 0 && r.x + r.width <= 360 && r.y >= 0 && r.y + r.height <= 640
    })
    .toBe(true)
  const after = await offset()
  expect(after.y).toBeGreaterThan(before.y + 1)
  expect(after.x).toBeLessThan(before.x - 1)
  await page.setViewportSize({ width: 320, height: 640 })
  const results = await new AxeBuilder({ page }).analyze()
  expect(results.violations).toEqual([])
  // eslint-disable-next-line no-undef -- the callback runs in the browser
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})

test('on a narrow phone the map sits under the clue text, and a jitter after a press does not move on', async ({
  page,
}) => {
  await stubSolver(page, { size: { rows: 10, cols: 20 } })
  await page.setViewportSize({ width: 320, height: 640 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(URL)
  const map = page.getByTestId('overview-map')
  const text = await page.locator('.sv-cluebar-text').boundingBox()
  const box = await map.boundingBox()
  expect(text.width).toBeGreaterThan(150)
  expect(box.y).toBeGreaterThanOrEqual(text.y + text.height)
  const spot = () => page.evaluate(() => [window.scrollY, document.querySelector('.sv-scroll').scrollLeft]) // eslint-disable-line no-undef -- browser
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 3)
  await page.mouse.down()
  const pressed = await spot()
  await page.mouse.move(box.x + box.width / 2 + 1, box.y + box.height - 3)
  await page.waitForTimeout(200)
  expect(await spot()).toEqual(pressed)
  await page.mouse.up()
})

test('the overview map is hidden on a board that fits the screen', async ({ page }) => {
  await stubSolver(page, { size: { rows: 3, cols: 8 } })
  await page.setViewportSize({ width: 1200, height: 1000 })
  await page.goto(URL)
  await expect(page.locator('.sv-grid')).toBeVisible()
  await expect(page.getByTestId('overview-map')).toHaveCount(0)
})

test.describe('zoom and rotation keep the current square in view', () => {
  const portrait = { width: 390, height: 844 }
  const landscape = { width: 844, height: 390 }
  const zoom = (page, name) => page.getByRole('button', { name }).click()
  const spot = (page) => page.evaluate(() => [window.scrollY, document.querySelector('.sv-scroll').scrollLeft]) // eslint-disable-line no-undef -- browser
  // Row 3, column 10: the clue sits before the first column, so this is its tenth square.
  const select = async (page) => {
    await page.getByRole('button', { name: 'שורה 3', exact: true }).click()
    for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowLeft')
    await expect.poll(() => cursorVisible(page)).toBe(true)
  }

  test.beforeEach(async ({ page }) => {
    await stubSolver(page, { size: { rows: 12, cols: 12 } })
    await page.addInitScript(() => localStorage.setItem('solver:zoom:v1', 'fit'))
    await page.setViewportSize(portrait)
    await page.goto(URL)
  })

  test('after each zoom button', async ({ page }) => {
    await select(page)
    for (const name of ['הגדלה', 'הגדלה', 'איפוס הגודל', 'הקטנה']) {
      await zoom(page, name)
      await expect.poll(() => cursorVisible(page), name).toBe(true)
    }
  })

  test('after turning the phone, both ways', async ({ page }) => {
    await zoom(page, 'הגדלה')
    await page.setViewportSize(landscape)
    await select(page)
    await page.setViewportSize(portrait)
    await expect.poll(() => cursorVisible(page)).toBe(true)
    await page.setViewportSize(landscape)
    await expect.poll(() => cursorVisible(page)).toBe(true)
  })

  test('with the board mostly below the screen, the square stays in view sideways and the page stays put', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await zoom(page, 'איפוס הגודל')
    await page.getByRole('button', { name: 'שורה 12', exact: true }).click()
    for (let i = 0; i < 11; i++) await page.keyboard.press('ArrowLeft') // the leftmost square
    await expect.poll(() => cursorVisible(page)).toBe(true)
    await page.waitForTimeout(500) // let the smooth scrolling settle
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' })) // eslint-disable-line no-undef -- browser
    const insideSideways = () =>
      page.evaluate(() => {
        /* eslint-disable no-undef -- runs in the browser */
        const cell = document.querySelector('.is-cursor').getBoundingClientRect()
        const box = document.querySelector('.sv-scroll').getBoundingClientRect()
        return { below: cell.bottom > window.innerHeight, x: cell.left >= box.left - 1 && cell.right <= box.right + 1 }
        /* eslint-enable no-undef */
      })
    expect(await insideSideways()).toEqual({ below: true, x: true })
    await zoom(page, 'הקטנה')
    await page.waitForTimeout(300)
    await zoom(page, 'הגדלה')
    await expect.poll(async () => (await insideSideways()).x).toBe(true)
    expect((await spot(page))[0]).toBe(0)
  })

  test('a square the player scrolled away from stays out of view', async ({ page }) => {
    await zoom(page, 'הגדלה')
    await select(page)
    await page.waitForTimeout(500) // let the smooth scrolling settle
    await page.evaluate(() => document.querySelector('.sv-scroll').scrollTo({ left: 0, behavior: 'instant' })) // eslint-disable-line no-undef -- browser
    expect(await cursorVisible(page)).toBe(false)
    await zoom(page, 'הגדלה')
    await page.waitForTimeout(300)
    expect((await spot(page))[1]).toBe(0)
    await page.setViewportSize({ width: 360, height: 844 })
    await page.waitForTimeout(300)
    expect((await spot(page))[1]).toBe(0)
  })
})

test('Check and Reveal stay in reach at the bottom of a tall board', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('landing:lang', 'en'))
  await stubSolver(page, { size: { rows: 20, cols: 15 } })
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto(URL)
  await page.getByRole('button', { name: 'שורה 1', exact: true }).click()
  await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' })) // eslint-disable-line no-undef -- browser
  for (const name of ['Check', 'Reveal']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 })
  }
  expect((await page.locator('.sv-cluebar').boundingBox()).height).toBeLessThanOrEqual(160)
  await page.getByRole('button', { name: 'Reveal', exact: true }).click()
  await page.getByRole('button', { name: 'Word', exact: true }).click()
  await expect(page.getByRole('group', { name: 'Reveal' })).toBeInViewport({ ratio: 1 })
})

test('at 320px Check and Reveal share a row with the overview map', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('landing:lang', 'en'))
  await stubSolver(page, { size: { rows: 20, cols: 15 } })
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto(URL)
  const map = await page.getByTestId('overview-map').boundingBox()
  for (const name of ['Check', 'Reveal']) {
    const button = await page.getByRole('button', { name, exact: true }).boundingBox()
    expect(button.y).toBeLessThan(map.y + map.height)
    expect(button.y + button.height).toBeGreaterThan(map.y)
  }
  // eslint-disable-next-line no-undef -- the callback runs in the browser
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})

// Playwright's touchscreen is single-touch, so two fingers are synthetic PointerEvents on the frame.
test.describe('pinch to zoom', () => {
  test.use({ hasTouch: true })
  test.beforeEach(async ({ page }) => {
    await stubSolver(page, { size: { rows: 20, cols: 15 } })
    await page.setViewportSize({ width: 360, height: 640 })
    await page.goto(URL)
    await expect(page.locator('.sv-frame')).toBeVisible()
  })

  // Two touches centred on the frame's visible middle, moving from `from` px apart to `to` px apart.
  /* eslint-disable no-undef -- the callbacks below run in the browser */
  const pinch = (page, from, to, { release = true, end = 'pointerup' } = {}) =>
    page.evaluate(
      ([f, t, rel, end]) => {
        const frame = document.querySelector('.sv-frame')
        const cx = 180
        const cy = 400
        const fire = (type, id, x, target = frame) =>
          target.dispatchEvent(
            new PointerEvent(type, {
              pointerId: id,
              pointerType: 'touch',
              clientX: x,
              clientY: cy,
              bubbles: true,
              isPrimary: id === 1,
            })
          )
        fire('pointerdown', 1, cx - f / 2)
        fire('pointerdown', 2, cx + f / 2)
        for (let i = 1; i <= 5; i++) {
          const d = f + ((t - f) * i) / 5
          fire('pointermove', 1, cx - d / 2, window)
          fire('pointermove', 2, cx + d / 2, window)
        }
        const during = frame.style.transform
        if (rel) {
          fire(end, 1, cx - t / 2, window)
          fire(end, 2, cx + t / 2, window)
        }
        return during
      },
      [from, to, release, end]
    )

  /* eslint-enable no-undef */
  test('pinching out raises the level, in lowers it, and no transform is left behind', async ({ page }) => {
    const frame = page.locator('.sv-frame')
    await expect(frame).toHaveAttribute('data-zoom', 'comfortable')
    expect(await pinch(page, 100, 160)).toContain('scale')
    await expect(frame).toHaveAttribute('data-zoom', 'large')
    expect(await frame.evaluate((el) => el.style.transform)).toBe('')
    await pinch(page, 160, 100)
    await expect(frame).toHaveAttribute('data-zoom', 'comfortable')
    await pinch(page, 160, 100)
    await expect(frame).toHaveAttribute('data-zoom', 'fit')
  })

  test('a pinch starts from where a finger is now, not where it landed', async ({ page }) => {
    /* eslint-disable no-undef -- runs in the browser */
    await page.evaluate(() => {
      const frame = document.querySelector('.sv-frame')
      const fire = (type, id, x, target = window) =>
        target.dispatchEvent(
          new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: 400, bubbles: true })
        )
      fire('pointerdown', 1, 100, frame)
      fire('pointermove', 1, 20) // alone, before the second finger lands
      fire('pointerdown', 2, 220, frame)
      fire('pointermove', 2, 222) // 200px apart then, 202 now: no pinch
      fire('pointerup', 1, 20)
      fire('pointerup', 2, 222)
    })
    /* eslint-enable no-undef */
    await expect(page.locator('.sv-frame')).toHaveAttribute('data-zoom', 'comfortable')
  })

  test('a gesture the browser cancels leaves the zoom and the frame as they were', async ({ page }) => {
    const frame = page.locator('.sv-frame')
    expect(await pinch(page, 100, 160, { end: 'pointercancel' })).toContain('scale')
    expect(await frame.evaluate((el) => el.style.transform)).toBe('')
    await expect(frame).toHaveAttribute('data-zoom', 'comfortable')
  })

  test('a small pinch changes nothing, and the toolbar buttons still work', async ({ page }) => {
    const frame = page.locator('.sv-frame')
    await pinch(page, 100, 108)
    await expect(frame).toHaveAttribute('data-zoom', 'comfortable')
    await page.getByRole('button', { name: 'הגדלה' }).click()
    await expect(frame).toHaveAttribute('data-zoom', 'large')
  })

  // Headless Chromium does not scroll from synthetic touch input (even with the old touch-action), so
  // native one-finger scrolling is checked by hand; here only that the frame leaves panning to the browser.
  test('the frame leaves one-finger panning to the browser', async ({ page }) => {
    const frame = page.locator('.sv-frame')
    // eslint-disable-next-line no-undef -- runs in the browser
    expect(await frame.evaluate((el) => getComputedStyle(el).touchAction)).toBe('pan-x pan-y')
  })
})

test('a solved board leaves pinching to the browser', async ({ page }) => {
  await stubSolver(page, { completedAt: '2026-01-01T00:00:00Z' })
  await page.goto(URL)
  await expect(page.locator('.sv-frame')).toHaveCSS('touch-action', 'manipulation')
})

test.describe('session sync', () => {
  test('a broadcast reads the session again, and an older read does not replace a newer one', async ({ page }) => {
    let row = session
    let reads = 0
    await stubSolver(page, {
      readSession: () => {
        reads += 1
        return [row]
      },
    })
    const server = await stubRealtime(page)
    await page.goto(URL)
    await expect(page.locator('.sv-grid')).toBeVisible()
    await expect.poll(() => !!server.push).toBe(true)
    const letters = page.locator('.sv-letter')
    row = { ...session, filled_cells: { '0,1': 'ש' }, revision: 2 }
    server.push(row)
    await expect(letters).toHaveText(['ש'])
    row = { ...session, revision: 1 }
    const before = reads
    server.push(row)
    await expect.poll(() => reads).toBeGreaterThan(before)
    await page.waitForTimeout(300)
    await expect(letters).toHaveText(['ש'])
  })

  test('joining the channel reads the session again', async ({ page }) => {
    let row = session
    await stubSolver(page, { readSession: () => [row] })
    const server = await stubRealtime(page, { holdJoin: true })
    await page.goto(URL)
    await expect(page.locator('.sv-grid')).toBeVisible()
    await expect.poll(() => !!server.join).toBe(true)
    // Typed by someone else between the first read and the join, so no broadcast reaches this tab.
    row = { ...session, filled_cells: { '0,1': 'ש' }, revision: 1 }
    server.join()
    await expect(page.locator('.sv-letter')).toHaveText(['ש'])
  })

  test('the session table is never read', async ({ page }) => {
    const reads = []
    page.on('request', (r) => r.url().includes('/rest/v1/solver_sessions') && reads.push(r.url()))
    const asked = page.waitForRequest((r) => r.url().includes('/rpc/get_session') && r.method() === 'POST')
    await page.goto(URL)
    expect((await asked).postDataJSON()).toEqual({ p_session_id: SID })
    await expect(page.locator('.sv-grid')).toBeVisible()
    expect(reads).toEqual([])
  })
})

test('the solved dialog holds focus, returns it on close and scrolls on a short screen', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('landing:lang', 'en'))
  await page.setViewportSize({ width: 640, height: 260 })
  await finishWhileOpen(page)
  const dialog = page.getByRole('dialog', { name: 'Solved!' })
  const inDialogOrBody = () =>
    // eslint-disable-next-line no-undef -- the callback runs in the browser
    page.evaluate(() => document.activeElement === document.body || !!document.activeElement.closest('dialog'))
  await expect(dialog.getByRole('button', { name: 'View the board' })).toBeFocused()
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab')
    // Focus cycles inside the dialog. After the last button Chromium may hand focus to its own UI, which
    // shows as body; it must never reach the page behind.
    expect(await inDialogOrBody()).toBe(true)
  }
  await page.keyboard.press('Shift+Tab')
  expect(await inDialogOrBody()).toBe(true)
  // The card is taller than the screen, so the overlay itself must scroll, from the card's top to its last link.
  const m = await dialog.evaluate((el) => ({ scrolls: el.scrollHeight > el.clientHeight, top: el.scrollTop }))
  expect(m.scrolls).toBe(true)
  const heading = dialog.getByRole('heading')
  const last = dialog.getByRole('link', { name: 'Back to puzzles' })
  await last.scrollIntoViewIfNeeded()
  await expect(last).toBeInViewport({ ratio: 1 })
  expect(await dialog.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  await dialog.evaluate((el) => el.scrollTo(0, 0))
  await expect(heading).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('body')).not.toBeFocused()
  await expect(page.getByText('Solved! ✓')).toBeFocused()
})

test('the session menu is a plain disclosure and keeps keyboard focus', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('landing:lang', 'en'))
  await page.goto(URL)
  const trigger = page.getByRole('button', { name: 'Menu' })
  await trigger.click()
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(page.getByRole('menuitem')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await trigger.click()
  await page.getByRole('button', { name: 'New game on this board' }).click()
  await expect(page.getByRole('button', { name: 'Start a new game' })).toBeFocused()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(trigger).toBeFocused()
})

test('the check and reveal menus close on Escape and on an outside press', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('landing:lang', 'en'))
  await page.goto(URL)
  await page.getByRole('button', { name: 'כוכב יום' }).click()
  for (const name of ['Check', 'Reveal']) {
    const trigger = page.getByRole('button', { name, exact: true })
    await trigger.click()
    await expect(trigger).toHaveAttribute('aria-expanded', 'true')
    await page.keyboard.press('Escape')
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await expect(trigger).toBeFocused()
    await trigger.click()
    await page.getByRole('heading', { level: 1 }).click()
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  }
})

for (const lang of ['he', 'en']) {
  test(`the check and reveal menus open under the button that was pressed (${lang})`, async ({ page }) => {
    await page.addInitScript((l) => localStorage.setItem('landing:lang', l), lang)
    await page.goto(URL)
    await page.getByRole('button', { name: 'כוכב יום' }).click()
    const popover = page.locator('.sv-popover')
    const expectUnder = async (trigger) => {
      await expect(async () => {
        const [menu, button, bar] = await Promise.all(
          [popover, trigger, page.locator('.sv-cluebar')].map((l) => l.boundingBox())
        )
        // Centred on the button, unless that would take it past a side of the bar.
        const centred = button.x + button.width / 2 - menu.width / 2
        const x = Math.max(bar.x + 2, Math.min(centred, bar.x + bar.width - 2 - menu.width))
        expect(Math.abs(menu.x - x)).toBeLessThan(2)
        expect(menu.y).toBeGreaterThanOrEqual(bar.y + bar.height)
      }).toPass()
    }
    // One menu stays open while the window narrows: it follows its button.
    for (const name of [lang === 'he' ? 'בדיקה' : 'Check', lang === 'he' ? 'חשיפה' : 'Reveal']) {
      await page.setViewportSize({ width: 900, height: 800 })
      const trigger = page.getByRole('button', { name, exact: true })
      await trigger.click()
      for (const width of [900, 500, 320]) {
        await page.setViewportSize({ width, height: 800 })
        await expectUnder(trigger)
      }
      await page.keyboard.press('Escape')
    }
    // The confirmation is wider than the two choices it replaces.
    const reveal = page.getByRole('button', { name: lang === 'he' ? 'חשיפה' : 'Reveal', exact: true })
    await reveal.click()
    await popover.getByRole('button', { name: lang === 'he' ? 'מילה' : 'Word', exact: true }).click()
    await expectUnder(reveal)
  })
}

// 360x400 is a phone with the keyboard open: the bar can sit at the very bottom of it.
for (const lang of ['he', 'en']) {
  test(`the check and reveal menus are on screen from any scroll position on a short screen (${lang})`, async ({
    page,
  }) => {
    await page.addInitScript((l) => localStorage.setItem('landing:lang', l), lang)
    await stubSolver(page, { size: { rows: 20, cols: 15 } })
    await page.setViewportSize({ width: 360, height: 400 })
    await page.goto(URL)
    await page.getByRole('button', { name: 'שורה 1', exact: true }).click()
    const [check, reveal, word] = lang === 'he' ? ['בדיקה', 'חשיפה', 'מילה'] : ['Check', 'Reveal', 'Word']
    const popover = page.locator('.sv-popover')
    const expectOnScreen = async (trigger) => {
      await expect(popover).toBeInViewport({ ratio: 1 })
      const [menu, button] = await Promise.all([popover.boundingBox(), trigger.boundingBox()])
      expect(menu.y).toBeGreaterThanOrEqual(button.y + button.height) // still under its button
      expect(button.y).toBeGreaterThanOrEqual(0)
    }
    for (const top of [0, 150, 600]) {
      for (const name of [check, reveal]) {
        await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), top) // eslint-disable-line no-undef -- browser
        const trigger = page.getByRole('button', { name, exact: true })
        // Not Playwright's click, which would first scroll the button to where it likes.
        await trigger.dispatchEvent('click')
        await expectOnScreen(trigger)
        if (name === reveal) {
          await popover.getByRole('button', { name: word, exact: true }).dispatchEvent('click')
          await expectOnScreen(trigger)
        }
        await page.keyboard.press('Escape')
        await expect(popover).toHaveCount(0)
      }
    }
  })
}

test('an open menu follows its button when the overview map appears and moves it', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('landing:lang', 'en'))
  await stubSolver(page, { size: { rows: 10, cols: 5 } })
  await page.setViewportSize({ width: 500, height: 1600 })
  await page.goto(URL)
  await page.getByRole('button', { name: 'שורה 1', exact: true }).click()
  const trigger = page.getByRole('button', { name: 'Check', exact: true })
  await trigger.click()
  await expect(page.locator('.sv-map')).toHaveCount(0)
  const before = await trigger.boundingBox()
  await page.setViewportSize({ width: 500, height: 500 })
  await expect(page.locator('.sv-map')).toBeVisible()
  expect((await trigger.boundingBox()).x).not.toBeCloseTo(before.x, 0)
  await expect(async () => {
    const [menu, button, bar] = await Promise.all(
      [page.locator('.sv-popover'), trigger, page.locator('.sv-cluebar')].map((l) => l.boundingBox())
    )
    const centred = button.x + button.width / 2 - menu.width / 2
    const x = Math.max(bar.x + 2, Math.min(centred, bar.x + bar.width - 2 - menu.width))
    expect(Math.abs(menu.x - x)).toBeLessThan(2)
  }).toPass()
})

test('with others in the game, the reveal confirmation says everyone sees it, and they are told', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('landing:lang', 'en'))
  await stubSolver(page)
  const server = await stubRealtime(page)
  await page.goto(URL)
  await page.getByRole('button', { name: 'כוכב יום' }).click()
  const reveal = page.getByRole('button', { name: 'Reveal', exact: true })
  const askForWord = async () => {
    await reveal.click()
    await page.getByRole('button', { name: 'Word', exact: true }).click()
  }
  await askForWord()
  await expect(page.getByText('Reveal the word?', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')

  await expect.poll(() => server.presence != null).toBe(true)
  server.presence({ friend: { metas: [{ phx_ref: '1', clientId: 'friend', name: 'דנה' }] } })
  await expect(page.getByLabel('Player דנה')).toBeVisible()
  await askForWord()
  await expect(page.getByText('Reveal the word? Everyone in the game will see the letters.')).toBeVisible()
  await page.getByRole('button', { name: 'Yes, reveal' }).click()
  await expect.poll(() => server.frames.some((f) => f.includes('reveal'))).toBe(true)

  const note = page.getByText('Another player revealed letters')
  await expect(note).toHaveCount(0)
  server.reveal()
  await expect(note).toBeVisible()
  await expect(note).toHaveCount(0, { timeout: 8000 })
})

for (const width of [1100, 320]) {
  test(`the message of another player's reveal does not move the board (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    const server = await openClue(page)
    await expect.poll(() => server.realtime.reveal != null).toBe(true)
    const gridTop = async () => (await page.locator('.sv-grid').boundingBox()).y
    const before = await gridTop()

    server.realtime.reveal()
    // In the live region that was there before, so it is announced.
    const note = page.locator('[aria-live="polite"].sv-hanging')
    await expect(note).toHaveText('Another player revealed letters')
    expect(await gridTop()).toBe(before)
    // Nor does it hide the square being typed in, here in the top row.
    const [strip, cell] = await Promise.all([note, page.locator('.sv-grid .is-cursor')].map((l) => l.boundingBox()))
    const apart =
      strip.y >= cell.y + cell.height ||
      strip.y + strip.height <= cell.y ||
      strip.x >= cell.x + cell.width ||
      strip.x + strip.width <= cell.x
    expect(apart).toBe(true)
    await expect(note).toHaveText('', { timeout: 8000 })
    expect(await gridTop()).toBe(before)
  })
}

test('a Check announces how many letters are right and wrong, and marks a right one with a tick', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('landing:lang', 'en'))
  await stubSessionServer(page, { row: { filled_cells: { '0,1': 'ש', '0,2': 'ת' } } })
  await page.clock.install()
  await page.goto(URL)
  await page.getByRole('button', { name: 'כוכב יום' }).click()
  const checkWord = async () => {
    await page.getByRole('button', { name: 'Check', exact: true }).click()
    await page.getByRole('button', { name: 'Word', exact: true }).click()
  }
  await checkWord()
  const announced = page.getByText('Right: 1, wrong: 1')
  await expect(announced).toBeAttached()
  await expect(page.locator('.is-right')).toHaveCount(1)
  const tick = await page.locator('.is-right').evaluate(
    // eslint-disable-next-line no-undef -- runs in the browser
    (el) => getComputedStyle(el, '::after').content
  )
  expect(tick).toContain('✓')
  // The tick stays long enough to be noticed, then goes.
  await page.clock.runFor(3000)
  await expect(page.locator('.is-right')).toHaveCount(1)
  await page.clock.runFor(1500)
  await expect(page.locator('.is-right')).toHaveCount(0)
  // The same result again is a new node, so it is announced again.
  const before = await announced.elementHandle()
  await checkWord()
  await expect.poll(() => before.evaluate((node) => node.isConnected)).toBe(false)
  await expect(announced).toBeAttached()

  // The whole board, from the menu: the cursor goes to the wrong letter.
  await page.getByRole('button', { name: 'Check', exact: true }).click()
  await page.getByRole('button', { name: 'Whole board', exact: true }).click()
  await expect(page.locator('.is-wrong')).toHaveCount(1)
  await expect(page.locator('.is-wrong')).toHaveClass(/is-cursor/)
})

test('a board full of letters says why it is not solved', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('landing:lang', 'en'))
  await stubSessionServer(page, { row: { filled_cells: { '0,1': 'ש', '0,2': 'ת' } } })
  await page.clock.install()
  await page.goto(URL)
  const wrong = page.getByRole('status').filter({ hasText: 'The board is full, but there is a mistake' })
  const pencil = page.getByRole('status').filter({ hasText: 'Some letters are in pencil' })
  await expect(page.locator('.sv-letter')).toHaveCount(2)
  await expect(wrong).toHaveCount(0)

  // The last square in pencil.
  await page.getByRole('button', { name: 'כוכב יום' }).click()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Alt+p')
  await page.keyboard.type('ש')
  await expect(pencil).toBeVisible()
  await expect(page.getByRole('button', { name: 'Check the whole board' })).toHaveCount(0)

  await page.getByRole('button', { name: 'Check', exact: true }).click()
  await page.getByRole('button', { name: 'Word', exact: true }).click()
  // In the clue bar, which never covers it, and only for a few seconds.
  const result = page.locator('.sv-cluebar').getByText('Right: 1, wrong: 1, pencil not checked')
  await expect(result).toBeVisible()
  await page.clock.runFor(4500)
  await expect(result).toHaveCount(0)
  await page.getByRole('button', { name: 'Check', exact: true }).click()
  await page.getByRole('button', { name: 'Word', exact: true }).click()
  await expect(result).toBeVisible() // a repeat of the Check shows it again

  // The same letter in pen: the board is full and wrong.
  await page.keyboard.press('Alt+p')
  await page.keyboard.type('ש')
  await expect(wrong).toBeVisible()
  await expect(pencil).toHaveCount(0)

  // Seen however far the page is scrolled, on a screen as short as one with the keyboard open.
  await page.setViewportSize({ width: 360, height: 420 })
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)) // eslint-disable-line no-undef
  await expect(wrong).toBeInViewport()

  // Its button marks the wrong letter alone and takes the cursor there.
  await page.getByRole('button', { name: 'Check the whole board' }).click()
  await expect(page.locator('.is-wrong')).toHaveCount(1)
  await expect(page.locator('.is-wrong')).toHaveClass(/is-cursor/)
  await expect(page.locator('.is-wrong')).toBeInViewport()

  // Fixing the mistake solves the board.
  await page.keyboard.type('מ')
  await expect(page.getByRole('dialog', { name: 'Solved!' })).toBeVisible()
  await expect(wrong).toHaveCount(0)
})

// Scroll anchoring would scroll the page as the message grows the sticky bar, and the bar would cover the grid.
for (const width of [500, 320]) {
  test(`the full-board message does not cover the grid as it grows (${width}px)`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('landing:lang', 'he'))
    await page.setViewportSize({ width, height: 640 })
    const filled = {}
    for (let r = 0; r < 12; r++) for (let c = 1; c < 6; c++) filled[`${r},${c}`] = 'ב'
    delete filled['3,3']
    const server = await stubSessionServer(page, { size: { rows: 12, cols: 6 }, row: { filled_cells: filled } })
    await page.goto(URL)
    await expect(page.locator('.sv-letter')).toHaveCount(59)
    await expect(page.locator('.sv-map')).toBeVisible() // part of the bar's height
    await page.locator('.sv-grid .sv-cell--answer').nth(17).click()
    /* eslint-disable no-undef -- runs in the browser */
    const gap = () =>
      page.evaluate(
        () =>
          document.querySelector('.sv-grid').getBoundingClientRect().top -
          document.querySelector('.sv-cluebar').getBoundingClientRect().bottom
      )
    // The grid's top edge just under the stuck bar (8px is its `top`).
    await page.evaluate(() =>
      window.scrollBy(
        0,
        document.querySelector('.sv-grid').getBoundingClientRect().top -
          document.querySelector('.sv-cluebar').offsetHeight -
          8
      )
    )
    /* eslint-enable no-undef */
    expect(Math.abs(await gap())).toBeLessThan(1)

    // Another player pencils the last letter: one line. Then in pen: the line and its button, a taller message.
    // Scrolling lands on whole pixels, hence a tolerance of a little over one.
    server.friend({ rpc: 'set_pencil_cell', args: { p_key: '3,3', p_letter: 'ב' } })
    await expect(page.locator('.sv-fill-text')).not.toBeEmpty()
    await expect.poll(gap).toBeGreaterThan(-2)
    server.friend({ rpc: 'set_cell', args: { p_key: '3,3', p_letter: 'ב' } })
    const check = page.getByRole('button', { name: 'בדיקת כל התשבץ' })
    await expect(check).toBeInViewport()
    await expect.poll(gap).toBeGreaterThan(-2)

    await page.keyboard.type('ג')
    await expect.poll(() => server.row.filled_cells['3,3']).toBe('ג')
    await expect(check).toBeInViewport()
    await expect.poll(gap).toBeGreaterThan(-2)
  })
}

test('picking a word starts at a letter marked wrong, ahead of the empty squares', async ({ page }) => {
  const server = await stubSessionServer(page, {
    row: { filled_cells: { '0,1': 'ת' }, checked_cells: { '0,1': true } },
  })
  await page.goto(URL)
  await expect(page.locator('.is-wrong')).toHaveCount(1)
  await page.getByRole('button', { name: 'כוכב יום' }).click()
  await page.keyboard.type('שמש')
  await expect.poll(() => server.row.filled_cells).toEqual({ '0,1': 'ש', '0,2': 'מ', '0,3': 'ש' })
})

test('picking a full word goes to its letter marked wrong', async ({ page }) => {
  const server = await stubSessionServer(page, {
    row: { filled_cells: { '0,1': 'ש', '0,2': 'ת', '0,3': 'ש' }, checked_cells: { '0,2': true } },
  })
  await page.goto(URL)
  await expect(page.locator('.is-wrong')).toHaveCount(1)
  await page.getByRole('button', { name: 'כוכב יום' }).click()
  await page.keyboard.type('מ')
  await expect.poll(() => server.row.filled_cells).toEqual({ '0,1': 'ש', '0,2': 'מ', '0,3': 'ש' })
})

test('a whole-board Check that moves to another word does not move letters typed there', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('landing:lang', 'en'))
  const server = await stubSessionServer(page, {
    size: { rows: 2, cols: 4 },
    row: { filled_cells: { '0,1': 'א', '1,1': 'א', '1,2': 'ב' } },
  })
  await page.goto(URL)
  await page.getByRole('button', { name: 'שורה 1' }).click()
  await page.getByRole('button', { name: 'Check', exact: true }).click()
  await page.getByRole('button', { name: 'Whole board', exact: true }).click()
  await expect(page.locator('.is-wrong')).toHaveClass(/is-cursor/)
  await page.keyboard.type('אבג')
  await expect.poll(() => server.row.filled_cells).toEqual({ '0,1': 'א', '1,1': 'א', '1,2': 'א', '1,3': 'ג' })
})

test('the rename field shows a wide 12-character name in full on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.addInitScript(
    (key) => localStorage.setItem(key, JSON.stringify({ name: '7', clientId: 'me' })),
    `player:${SID}`
  )
  await page.goto(URL)
  await page.getByRole('button', { name: 'השם שלי: 7, לחיצה לשינוי שם' }).click()
  const box = page.getByRole('textbox', { name: 'השם שלך' })
  // eslint-disable-next-line no-undef -- the callback runs in the browser
  await page.evaluate(() => document.fonts.ready)
  for (const name of ['W'.repeat(12), 'ש'.repeat(12), 'TEST ממממממם']) {
    await box.fill(name)
    await expect(box).toHaveValue(name)
    expect(await box.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
  }
  // The page clips sideways overflow, so check the boxes themselves.
  for (const control of [
    box,
    page.getByRole('button', { name: 'שמירה' }),
    page.getByRole('button', { name: 'ביטול' }),
  ]) {
    await expect(control).toBeInViewport({ ratio: 1 })
  }
})

test('renaming returns focus to the name chip', async ({ page }) => {
  await page.addInitScript(
    (key) => localStorage.setItem(key, JSON.stringify({ name: '7', clientId: 'me' })),
    `player:${SID}`
  )
  await page.goto(URL)
  const chip = page.getByRole('button', { name: 'השם שלי: 7, לחיצה לשינוי שם' })
  for (const close of ['Escape', 'cancel', 'save']) {
    await chip.click()
    const box = page.getByRole('textbox', { name: 'השם שלך' })
    await expect(box).toBeFocused()
    if (close === 'Escape') await page.keyboard.press('Escape')
    else await page.getByRole('button', { name: close === 'cancel' ? 'ביטול' : 'שמירה' }).click()
    await expect(page.getByRole('button', { name: /לחיצה לשינוי שם/ })).toBeFocused()
  }
})

test('solving by typing opens the dialog; Escape closes it and focus is not left on the answer input', async ({
  page,
}) => {
  // A server that keeps the writes, so the board stays solved.
  const server = await stubSessionServer(page)
  await page.addInitScript(() => localStorage.setItem('landing:lang', 'en'))
  await page.goto(URL)
  await page.getByRole('button', { name: 'כוכב יום' }).click()
  await page.keyboard.type('שמש')
  const dialog = page.getByRole('dialog', { name: 'Solved!' })
  await expect(dialog).toBeVisible()
  await expect(page.locator('.sv-input')).not.toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText('Solved! ✓')).toBeFocused()
  await expect(page.locator('.sv-input')).not.toBeFocused()

  // A later visit opens on the grid with the line, and does not take focus to it.
  await expect.poll(() => server.row.completed_at).not.toBeNull()
  await page.reload()
  await expect(page.getByText('Solved! ✓')).toBeVisible()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText('Solved! ✓')).not.toBeFocused()
})

test('two players who finish a game and press "Play again" at once land in the same new one', async ({
  page,
  context,
}) => {
  const friend = await context.newPage()
  const players = [page, friend]
  // One table of new sessions for both pages, refusing a repeated id as the primary key does.
  const inserted = new Set()
  for (const player of players) {
    await stubSessionServer(player)
    await player.route('**/rest/v1/solver_sessions*', (route) => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
      const { id } = route.request().postDataJSON()
      if (inserted.has(id)) return route.fulfill({ status: 409, headers: CORS, json: { code: '23505' } })
      inserted.add(id)
      return route.fulfill({ status: 201, headers: CORS })
    })
    // The new game, as the one who did not create it reads it.
    await player.route('**/rest/v1/rpc/get_session', (route) => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
      const { p_session_id: id } = route.request().postDataJSON()
      if (!inserted.has(id)) return route.fallback()
      return route.fulfill({ headers: CORS, json: [{ ...session, id }] })
    })
    await player.goto(URL)
    await player.getByRole('button', { name: 'כוכב יום' }).click()
    await player.keyboard.type('שמש')
  }

  const playAgain = players.map((player) => player.getByRole('button', { name: 'שחקו שוב' }))
  for (const button of playAgain) await expect(button).toBeVisible()
  await Promise.all(playAgain.map((button) => button.click()))

  for (const player of players) await expect(player).not.toHaveURL(new RegExp(`${SID}$`))
  await expect(friend).toHaveURL(page.url())
  expect(inserted.size).toBe(1)
})

test('without native modal dialogs the solved card still shows and Escape closes it', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('landing:lang', 'en')
    // eslint-disable-next-line no-undef -- runs in the browser; stands in for Safari before 15.4
    delete HTMLDialogElement.prototype.showModal
  })
  await finishWhileOpen(page)
  const dialog = page.getByRole('dialog', { name: 'Solved!' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'View the board' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
})

test('a name taken by another player is replaced for this visit only', async ({ page }) => {
  const key = `player:${SID}`
  const stored = JSON.stringify({ name: 'דנה', clientId: 'zzz' })
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [key, stored])
  const realtime = await stubRealtime(page)
  await page.goto(URL)
  await expect.poll(() => realtime.presence != null).toBe(true)

  realtime.presence({ aaa: { metas: [{ phx_ref: '1', clientId: 'aaa', name: 'דנה' }] } })

  await expect(page.getByRole('status').filter({ hasText: 'השם "דנה" נתפס' })).toBeVisible()
  const kept = await page.evaluate((k) => localStorage.getItem(k), key)
  expect(JSON.parse(kept)).toMatchObject({ name: 'דנה', clientId: 'zzz' })
})

test('a solved game and an expired entry leave no player name in storage', async ({ page }) => {
  await stubSolver(page, { completedAt: '2026-01-01T00:00:00Z' })
  await page.addInitScript((key) => {
    localStorage.setItem(key, JSON.stringify({ name: '7', clientId: 'me' }))
    localStorage.setItem('player:old', JSON.stringify({ name: '8', clientId: 'me', seen: 0 }))
  }, `player:${SID}`)
  await page.goto(URL)
  await expect(page.getByText('פתרתם! ✓')).toBeVisible()
  const players = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('player:')))
  await expect.poll(players).toEqual([])
})

test('a solved game is no longer offered to continue', async ({ page }) => {
  await stubSolver(page, { completedAt: '2026-01-01T00:00:00Z' })
  const stored = JSON.stringify({ boardId: 'b1', sessionId: SID, title: 'לוח' })
  await page.addInitScript((v) => localStorage.setItem('solver:last-game:v1', v), stored)
  await page.goto(URL)
  await expect(page.getByText('פתרתם! ✓')).toBeVisible()
  await expect.poll(() => page.evaluate(() => localStorage.getItem('solver:last-game:v1'))).toBeNull()
})

test.describe('the session id is the fragment of the address', () => {
  const OTHER = '22222222-2222-4222-8222-222222222222'

  test('a missing or cut-off id offers a new game on the board', async ({ page }) => {
    for (const path of ['/b/b1/s', '/b/b1/s#', '/b/b1/s#abc', `/b/b1/s#${SID.slice(0, -1)}`]) {
      await page.goto('about:blank')
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('המשחק לא נמצא.')
    }
    await expect(page.getByRole('button', { name: 'משחק חדש בתשבץ הזה' })).toBeEnabled()
  })

  test('a missing id on a missing board says the puzzle was not found', async ({ page }) => {
    await page.route('**/rest/v1/boards?*', (route) =>
      route.request().method() === 'OPTIONS'
        ? route.fulfill({ status: 204, headers: CORS })
        : route.fulfill({ headers: { ...CORS, 'content-type': 'application/json' }, body: '[]' })
    )
    await page.goto('/b/nope/s')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('התשבץ הזה לא נמצא.')
  })

  test('characters after a whole id open that game and leave the address', async ({ page }) => {
    for (const junk of ['.', ')', '\u200f', '%20', '/', '?fbclid=x&utm=1', ' word']) {
      await page.goto('about:blank')
      await page.goto(`${URL}${junk}`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('לוח')
      await expect(page).toHaveURL(new RegExp(`/b/b1/s#${SID}$`))
    }
  })

  test('an old-form address shows the not-found page', async ({ page }) => {
    await page.goto(`/b/b1/s/${SID}`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('הדף לא נמצא.')
  })

  test('an unknown id says the game was not found', async ({ page }) => {
    await stubSolver(page, { readSession: () => [] })
    await page.goto(`/b/b1/s#${OTHER}`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('המשחק לא נמצא.')
  })

  for (const [lang, name] of [
    ['he', 'דלגו ללוח'],
    ['en', 'Skip to the board'],
  ]) {
    test(`the first tab stop leads into the grid and keeps the id in the address (${lang})`, async ({ page }) => {
      await page.addInitScript((l) => localStorage.setItem('landing:lang', l), lang)
      await page.goto(URL)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('לוח')
      await page.keyboard.press('Tab')
      const skip = page.getByRole('link', { name })
      await expect(skip).toBeFocused()
      await expect(skip).toBeInViewport({ ratio: 1 })
      await page.keyboard.press('Enter')
      await expect(page.locator('.sv-input')).toBeFocused()
      await page.keyboard.type('ש')
      await expect(page.locator('.sv-letter')).toHaveText('ש')
      await expect(page).toHaveURL(new RegExp(`/b/b1/s#${SID}$`))
    })
  }

  test('the skip link goes back to the selected word', async ({ page }) => {
    await page.goto(URL)
    await page.getByRole('button', { name: 'כוכב יום' }).click()
    await page.keyboard.type('ש')
    await page.getByRole('link', { name: 'דלגו ללוח' }).focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.sv-input')).toBeFocused()
    await page.keyboard.type('מ')
    await expect(page.locator('.sv-letter')).toHaveText(['ש', 'מ'])
  })

  // With no board to solve the link still focuses main, without replacing the session id in the address.
  test('with no board the skip link skips to the content', async ({ page }) => {
    await stubSolver(page, { readSession: () => [] })
    await page.goto(URL)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('המשחק לא נמצא.')
    await page.getByRole('link', { name: 'דלגו לתוכן' }).focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('main')).toBeFocused()
    await expect(page).toHaveURL(new RegExp(`/b/b1/s#${SID}$`))
  })

  test('changing the fragment on the open page loads that session', async ({ page }) => {
    await page.goto(URL)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('לוח')
    // From now on the server knows no other session.
    await page.route('**/rest/v1/rpc/get_session', (route) =>
      route.request().method() === 'OPTIONS'
        ? route.fulfill({ status: 204, headers: CORS })
        : route.fulfill({ headers: { ...CORS, 'content-type': 'application/json' }, body: '[]' })
    )
    await page.evaluate((id) => {
      // eslint-disable-next-line no-undef -- the callback runs in the browser
      window.location.hash = id
    }, OTHER)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('המשחק לא נמצא.')
  })
})

test('Latin keys get one hint to switch keyboards, and nothing is typed', async ({ page }) => {
  await page.goto(URL)
  await page.getByRole('button', { name: 'כוכב יום' }).click()
  await page.keyboard.type('ab')
  await expect(page.getByRole('status').filter({ hasText: 'המקלדת לא בעברית' })).toHaveCount(1)
  await expect(page.locator('.sv-letter')).toHaveCount(0)
  await page.keyboard.type('cd')
  await expect(page.getByText('המקלדת לא בעברית')).toHaveCount(1)
})

test('Escape leaves the grid for a visible hint that says so', async ({ page }) => {
  await page.goto(URL)
  const hint = page.locator('#sv-keys-hint')
  await expect(hint).toContainText('Esc')
  await page.getByRole('button', { name: 'כוכב יום' }).click()
  await expect(page.locator('.sv-input')).toHaveAttribute('aria-describedby', 'sv-keys-hint')
  await page.keyboard.press('Escape')
  await expect(hint).toBeFocused()
})

test('after Escape, Shift+Tab goes back to the toolbar and Tab goes on past the grid', async ({ page }) => {
  await page.goto(URL)
  const hint = page.locator('#sv-keys-hint')
  await page.getByRole('button', { name: 'כוכב יום' }).click()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Shift+Tab')
  const pencil = page.getByRole('button', { name: 'עיפרון' })
  await expect(pencil).toBeFocused()
  await expect(pencil).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'הקטנה' })).toBeFocused()

  await page.getByRole('button', { name: 'כוכב יום' }).click()
  await page.keyboard.press('Escape')
  await expect(hint).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(hint).not.toBeFocused()
  // Past the grid: whatever has focus now comes after the hint in the page.
  const after = await hint.evaluate((el) => {
    // eslint-disable-next-line no-undef -- the callback runs in the browser
    return !!(el.compareDocumentPosition(document.activeElement) & Node.DOCUMENT_POSITION_FOLLOWING)
  })
  expect(after).toBe(true)
})

test('a selected clue without focus is a bottom bar, not the ring that focus draws', async ({ page }) => {
  await page.goto(URL)
  const clue = page.getByRole('button', { name: 'כוכב יום' })
  await clue.click()
  await page.keyboard.press('Escape')
  await expect(clue).toHaveCSS('outline-style', 'none')
  await expect(clue).toHaveCSS('box-shadow', /0px -4px 0px 0px inset$/)
  await page.keyboard.press('Shift+Tab')
  await clue.focus()
  await expect(clue).toHaveCSS('outline-style', 'solid')
  // Still marked as selected inside the focus outline.
  await expect(clue).toHaveCSS('box-shadow', /0px -5px 0px 0px inset$/)
})

// Too long to read in its cell at any size, so the clue bar has to carry it.
test('the clue bar shows a 200-character clue in full', async ({ page }) => {
  const long = 'כוכב יום '.repeat(22) + 'זה'
  await page.route('**/rest/v1/boards*', (route) =>
    route.request().method() === 'OPTIONS'
      ? route.fulfill({ status: 204, headers: CORS })
      : route.fulfill({
          headers: CORS,
          json: {
            id: 'b1',
            title: 'לוח',
            status: 'published',
            rows: 1,
            cols: 4,
            cells: [Array(4).fill({ role: 'open' })],
            placements: [
              {
                id: 'p1',
                clueCellPos: { r: 0, c: 0 },
                path: [1, 2, 3].map((c) => ({ r: 0, c })),
                snapshot: { clue: long, answer: 'שמש', length: 3 },
              },
            ],
          },
        })
  )
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto(URL)
  await page.locator('.sv-clue').click()
  const bar = page.locator('.sv-cluebar-text [lang="he"]')
  await expect(bar).toHaveText(long)
  // Nothing of it spills out of the bar.
  const spill = await bar.evaluate((el) => {
    const text = el.getBoundingClientRect()
    const box = el.closest('.sv-cluebar').getBoundingClientRect()
    return [box.top - text.top, box.left - text.left, text.right - box.right, text.bottom - box.bottom]
  })
  expect(Math.max(...spill)).toBeLessThanOrEqual(0)
})

test('another player is shown on the grid in their own colour, and is told where I am', async ({ page }) => {
  await page.addInitScript((key) => {
    localStorage.setItem('landing:lang', 'en')
    localStorage.setItem(key, JSON.stringify({ name: '7', clientId: 'me' }))
  }, `player:${SID}`)
  const server = await stubRealtime(page)
  await page.goto(URL)
  await expect.poll(() => server.presence != null).toBe(true)
  await page.getByRole('button', { name: 'כוכב יום' }).click()
  const sent = () => server.frames.filter((f) => f.includes('cursor'))
  // Alone: nobody to tell.
  expect(sent()).toHaveLength(0)

  server.presence({ friend: { metas: [{ phx_ref: '1', clientId: 'friend', name: 'דנה' }] } })
  await expect.poll(() => sent().some((f) => f.includes('"key":"0,1"'))).toBe(true)
  const chip = page.getByLabel('Player דנה')
  const colour = (locator) => locator.evaluate((el) => el.computedStyleMap().get('background-color').toString())
  expect(await colour(chip)).not.toBe(await colour(page.getByRole('button', { name: /^You are 7/ })))

  server.cursor({ clientId: 'friend', key: '0,2' })
  const theirs = page.getByRole('gridcell', { name: /also here: דנה/ })
  await expect(theirs).toHaveAttribute('id', 'sv-cell-0-2')
  await expect(theirs.locator('.sv-peer-mark')).toHaveText('ד')
  expect(await colour(theirs.locator('.sv-peer-mark'))).toBe(await colour(chip))

  server.cursor({ clientId: 'friend', key: null })
  await expect(page.locator('.sv-peer')).toHaveCount(0)
})

const revealWord = async (page) => {
  await page.getByRole('button', { name: 'Reveal', exact: true }).click()
  await page.getByRole('button', { name: 'Word', exact: true }).click()
  await page.getByRole('button', { name: 'Yes, reveal' }).click()
}

const openClue = async (page, options) => {
  await page.addInitScript(() => localStorage.setItem('landing:lang', 'en'))
  const server = await stubSessionServer(page, options)
  await page.goto(URL)
  await page.getByRole('button', { name: 'כוכב יום' }).click()
  return server
}

test('a board finished by revealing is marked and only "complete"', async ({ page }) => {
  await openClue(page)
  await revealWord(page)
  await expect(page.getByRole('heading', { name: 'Board complete!' })).toBeVisible()
  await page.getByRole('button', { name: 'View the board' }).click()
  await expect(page.getByText('Board complete ✓')).toBeVisible()
  await expect(page.locator('.sv-reveal-mark')).toHaveCount(3)
  await expect(page.getByText('Revealed letter', { exact: true })).toBeVisible()
})

test('reveal marks and the "complete" message survive a reload', async ({ page }) => {
  const server = await openClue(page)
  await revealWord(page)
  await expect(page.getByRole('heading', { name: 'Board complete!' })).toBeVisible()
  // The dialog may be up before the stamp is saved.
  await expect.poll(() => server.row.completed_at).not.toBeNull()
  await page.reload()
  await expect(page.getByText('Board complete ✓')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.sv-reveal-mark')).toHaveCount(3)
})

test('a board finished by typing is "solved" and has no reveal marks', async ({ page }) => {
  await openClue(page)
  await page.keyboard.type('שמש')
  await expect(page.getByRole('heading', { name: 'Solved!' })).toBeVisible()
  await expect(page.locator('.sv-reveal-mark')).toHaveCount(0)
  await expect(page.getByText('Revealed letter', { exact: true })).toBeHidden()
})

test("another player's reveal is marked, locked, and counts at the finish", async ({ page }) => {
  const server = await openClue(page)
  await expect.poll(() => server.realtime.push != null).toBe(true)
  server.friend({ rpc: 'reveal_cell', args: { p_key: '0,1', p_letter: 'ש' } })
  await expect(page.locator('.sv-reveal-mark')).toHaveCount(1)
  await page.getByRole('textbox').focus()
  await page.keyboard.type('שמש') // the word is typed around the locked square
  await expect(page.getByRole('heading', { name: 'Board complete!' })).toBeVisible()
  expect(server.calls.filter((c) => c.args.p_key === '0,1')).toEqual([])
})

test('a letter typed over a reveal not yet heard of gives way to it, with Realtime down', async ({ page }) => {
  const server = await openClue(page, { holdJoin: true })
  await expect.poll(() => server.realtime.push != null).toBe(true)
  server.realtime.push = null // the friend's reveal is never broadcast here
  server.friend({ rpc: 'reveal_cell', args: { p_key: '0,1', p_letter: 'ש' } })
  await page.getByRole('textbox').focus()
  await page.keyboard.type('א')
  await expect(page.locator('.sv-letter')).toHaveText(['ש'])
  await expect(page.locator('.sv-reveal-mark')).toHaveCount(1)
})

test('a player who joins after a reveal sees the mark and cannot delete the letter', async ({ page }) => {
  const server = await openClue(page, { row: { filled_cells: { '0,1': 'ש' }, revealed_cells: { '0,1': true } } })
  await expect(page.locator('.sv-reveal-mark')).toHaveCount(1)
  await expect(page.getByText('Revealed letter', { exact: true })).toBeVisible()
  await page.getByRole('textbox').focus()
  await page.keyboard.press('Backspace')
  await expect(page.locator('.sv-letter')).toHaveText(['ש'])
  expect(server.row.filled_cells).toEqual({ '0,1': 'ש' })
})

test('a revealed letter not yet saved is saved, and still marked, after a reload', async ({ page }) => {
  const server = await openClue(page)
  server.fail('reveal_cell', { status: 0, times: Infinity })
  await revealWord(page)
  await expect(page.locator('.sv-reveal-mark')).toHaveCount(3)
  page.on('dialog', (dialog) => dialog.accept()) // the unsaved-letters warning
  await page.reload()
  server.fail('reveal_cell', { times: 0 })
  await expect(page.getByRole('heading', { name: 'Board complete!' })).toBeVisible()
  await expect(page.locator('.sv-reveal-mark')).toHaveCount(3)
})

test('a revealed letter is locked: typing and Backspace skip over it', async ({ page }) => {
  await openClue(page)
  const letters = page.locator('.sv-letter')
  await page.keyboard.press('ArrowLeft') // onto the middle square
  await page.getByRole('button', { name: 'Reveal', exact: true }).click()
  await page.getByRole('button', { name: 'Square', exact: true }).click()
  await page.getByRole('button', { name: 'Yes, reveal' }).click()
  await expect(letters).toHaveText(['מ'])
  await page.getByRole('textbox').focus()
  await page.keyboard.type('א') // on the revealed square: goes to the next one
  await expect(letters).toHaveText(['מ', 'א'])
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Backspace') // back over the revealed square
  await page.keyboard.type('בג')
  await expect(letters).toHaveText(['ב', 'מ', 'ג'])
  await expect(page.locator('.sv-reveal-mark')).toHaveCount(1)
})

test('a whole word typed over a revealed letter still lands in place', async ({ page }) => {
  await openClue(page)
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft') // onto the last square
  await page.getByRole('button', { name: 'Reveal', exact: true }).click()
  await page.getByRole('button', { name: 'Square', exact: true }).click()
  await page.getByRole('button', { name: 'Yes, reveal' }).click()
  await expect(page.locator('.sv-reveal-mark')).toHaveCount(1)
  await page.getByRole('button', { name: 'כוכב יום' }).click()
  await page.keyboard.type('שמש')
  await expect(page.getByRole('heading', { name: 'Board complete!' })).toBeVisible()
})

test('a word revealed after it was picked can be typed whole', async ({ page }) => {
  await openClue(page)
  await page.getByRole('button', { name: 'Reveal', exact: true }).click()
  await page.getByRole('button', { name: 'Square', exact: true }).click()
  await page.getByRole('button', { name: 'Yes, reveal' }).click()
  await expect(page.locator('.sv-reveal-mark')).toHaveCount(1)
  await page.getByRole('textbox').focus()
  await page.keyboard.type('שמש')
  await expect(page.getByRole('heading', { name: 'Board complete!' })).toBeVisible()
})

// A phone keyboard that holds a word before committing it, driven through Chromium's own IME calls.
test.describe('letters the keyboard is still composing', () => {
  const start = async (page) => {
    await page.goto(URL)
    await page.getByRole('button', { name: 'כוכב יום' }).click()
    const cdp = await page.context().newCDPSession(page)
    return {
      compose: (text) =>
        cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length }),
      commit: (text) => cdp.send('Input.insertText', { text }),
    }
  }
  const letters = (page) => page.locator('.sv-letter')

  test('show on the board, follow the keyboard and are not doubled by the commit', async ({ page }) => {
    const ime = await start(page)
    await ime.compose('ש')
    await ime.compose('שמ')
    await expect(letters(page)).toHaveText(['ש', 'מ'])
    await ime.compose('ש') // deleted while composing
    await expect(letters(page)).toHaveText(['ש'])
    await ime.compose('')
    await expect(letters(page)).toHaveCount(0)
    await ime.compose('שמ')
    await ime.commit('של') // a tapped suggestion
    await expect(letters(page)).toHaveText(['ש', 'ל'])
    await page.keyboard.type('ם') // saved as מ
    await expect(letters(page)).toHaveText(['ש', 'ל', 'מ'])
    await page.keyboard.press('Backspace')
    await expect(letters(page)).toHaveText(['ש', 'ל'])
  })

  test('stay in their word after the next-clue button, and the next word starts clean', async ({ page }) => {
    const ime = await start(page)
    await ime.compose('שמ')
    await page.getByRole('button', { name: 'ההגדרה הבאה' }).click()
    await expect(page.locator('.sv-input')).toBeFocused()
    await ime.compose('א')
    await expect(letters(page)).toHaveText(['ש', 'מ', 'א'])
  })

  test('stay in their word after a clue tap', async ({ page }) => {
    const ime = await start(page)
    await ime.compose('שמ')
    await page.getByRole('button', { name: 'כוכב יום' }).click()
    await ime.compose('ש') // the word's one empty square
    await expect(letters(page)).toHaveText(['ש', 'מ', 'ש'])
  })

  test('stay after the field is left, and typing goes on when it is entered again', async ({ page }) => {
    const ime = await start(page)
    await ime.compose('שמ')
    await page.keyboard.press('Escape')
    await expect(page.locator('.sv-input')).not.toBeFocused()
    await expect(letters(page)).toHaveText(['ש', 'מ'])
    await page.getByRole('button', { name: 'כוכב יום' }).click()
    await ime.compose('ש')
    await expect(letters(page)).toHaveText(['ש', 'מ', 'ש'])
  })

  test('pass over a revealed square', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('landing:lang', 'en'))
    await stubSessionServer(page)
    const { compose } = await start(page)
    await page.keyboard.press('ArrowLeft')
    await page.getByRole('button', { name: 'Reveal', exact: true }).click()
    await page.getByRole('button', { name: 'Square', exact: true }).click()
    await page.getByRole('button', { name: 'Yes, reveal' }).click()
    await page.getByRole('textbox').focus()
    await page.keyboard.press('ArrowRight')
    await compose('א')
    await compose('אב')
    await expect(letters(page)).toHaveText(['א', 'מ', 'ב'])
    await compose('א')
    await expect(letters(page)).toHaveText(['א', 'מ'])
  })

  test('composed with no word selected do not move into the word picked next', async ({ page }) => {
    await page.goto(URL)
    const cdp = await page.context().newCDPSession(page)
    const compose = (text) =>
      cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length })
    await page.locator('.sv-input').focus()
    await compose('שמ')
    await page.getByRole('button', { name: 'כוכב יום' }).click()
    await compose('ש')
    await expect(letters(page)).toHaveText(['ש'])
  })
})

test.describe('typing a word whose first square is already filled', () => {
  const start = async (page) => {
    const server = await stubSessionServer(page, { row: { filled_cells: { '0,1': 'ש' } } })
    await page.goto(URL)
    await expect(page.locator('.sv-letter')).toHaveText(['ש'])
    await page.getByRole('button', { name: 'כוכב יום' }).click()
    return server
  }
  const letters = (page) => page.locator('.sv-letter')

  test('the whole word goes into place', async ({ page }) => {
    const server = await start(page)
    await page.keyboard.type('שמש')
    await expect(letters(page)).toHaveText(['ש', 'מ', 'ש'])
    await expect.poll(() => server.row.filled_cells).toEqual({ '0,1': 'ש', '0,2': 'מ', '0,3': 'ש' })
  })

  // Every letter the page sent, as "cell=letter".
  const sent = (server) =>
    server.calls.filter((c) => c.rpc === 'set_cell').map((c) => `${c.args.p_key}=${c.args.p_letter}`)

  test('the others never get a letter in a square it was not typed into', async ({ page }) => {
    const server = await start(page)
    await page.keyboard.type('שמ')
    await expect(letters(page)).toHaveText(['ש', 'ש', 'מ'])
    await page.keyboard.type('ש')
    await expect.poll(() => server.row.filled_cells).toEqual({ '0,1': 'ש', '0,2': 'מ', '0,3': 'ש' })
    expect([...new Set(sent(server))].sort()).toEqual(['0,2=מ', '0,3=ש'])
  })

  test('nor while the keyboard is still composing the word', async ({ page }) => {
    const server = await start(page)
    const cdp = await page.context().newCDPSession(page)
    for (const text of ['ש', 'שמ', 'שמש']) {
      await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length })
    }
    await expect.poll(() => server.row.filled_cells).toEqual({ '0,1': 'ש', '0,2': 'מ', '0,3': 'ש' })
    expect([...new Set(sent(server))].sort()).toEqual(['0,2=מ', '0,3=ש'])
  })

  test('letters that may be a retype are sent once the player stops', async ({ page }) => {
    const server = await start(page)
    await page.keyboard.type('ש')
    await expect(letters(page)).toHaveText(['ש', 'ש'])
    expect(sent(server)).toEqual([])
    await expect.poll(() => server.row.filled_cells, { timeout: 8000 }).toEqual({ '0,1': 'ש', '0,2': 'ש' })
  })

  test('letters that may be a retype are sent when the cursor moves on', async ({ page }) => {
    const server = await start(page)
    await page.keyboard.type('ש')
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => sent(server), { timeout: 2000 }).toEqual(['0,2=ש'])
  })

  test('only the missing letters fill the empty squares', async ({ page }) => {
    await start(page)
    await page.keyboard.type('מש')
    await expect(letters(page)).toHaveText(['ש', 'מ', 'ש'])
  })

  test('letters go in where they are typed after the cursor was moved', async ({ page }) => {
    await start(page)
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.type('שמש')
    await expect(letters(page)).toHaveText(['ש', 'ש', 'ש'])
  })

  test('a composed whole word goes into place, and deleting it keeps the filled square', async ({ page }) => {
    const server = await start(page)
    const cdp = await page.context().newCDPSession(page)
    const compose = (text) =>
      cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length })
    await compose('ש')
    await compose('שמ')
    // Not the answer: the right word would solve the board, and a solved board ignores the deletion.
    await compose('שמא')
    await expect(letters(page)).toHaveText(['ש', 'מ', 'א'])
    await expect.poll(() => server.row.filled_cells).toEqual({ '0,1': 'ש', '0,2': 'מ', '0,3': 'א' })
    await compose('')
    await expect(letters(page)).toHaveText(['ש'])
    await expect.poll(() => server.row.filled_cells).toEqual({ '0,1': 'ש' })
  })
})

test('a double-click in the check and reveal menus acts once and never reaches the grid', async ({ page }) => {
  await openClue(page)
  const cursor = page.locator('[aria-selected="true"]')
  const at = await cursor.getAttribute('id')
  const button = (name) => page.getByRole('button', { name, exact: true })

  await button('Check').click()
  await button('Word').dblclick()
  await expect(cursor).toHaveAttribute('id', at)

  // The first choice opens the confirmation; the second click must not answer it.
  await button('Reveal').click()
  await button('Square').dblclick()
  await expect(button('Yes, reveal')).toBeVisible()
  await expect(page.locator('.sv-reveal-mark')).toHaveCount(0)

  await page.waitForTimeout(600) // past the double-click window
  await button('Yes, reveal').dblclick()
  await expect(page.locator('.sv-reveal-mark')).toHaveCount(1)
  await expect(cursor).toHaveAttribute('id', at)
})

test('a player mark leaves the tick of a right letter readable at every zoom level', async ({ page }) => {
  // The fake clock keeps the 4s flash up however slow the runner is.
  await page.clock.install()
  const server = await openClue(page, { row: { filled_cells: { '0,1': 'ש' } } })
  await expect.poll(() => server.realtime.presence != null).toBe(true)
  const metas = (clientId) => ({ metas: [{ phx_ref: clientId, clientId, name: clientId }] })
  server.realtime.presence({ dana: metas('dana'), noa: metas('noa') })
  await expect.poll(() => server.realtime.cursor != null).toBe(true)
  for (const clientId of ['dana', 'noa']) server.realtime.cursor({ clientId, key: '0,1' })
  // Both marks, on my own cursor square: its ring pushes them furthest into the cell.
  const cell = page.locator('#sv-cell-0-1')
  await expect(cell.locator('.sv-peer-mark')).toHaveCount(2)
  await cell.click()
  await expect(cell).toHaveClass(/is-cursor/)
  await page.getByRole('button', { name: 'Check', exact: true }).click()
  await page.getByRole('button', { name: 'Word', exact: true }).click()
  await expect(cell).toHaveClass(/is-right/)

  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 720 })
    for (const level of ['fit', 'comfortable', 'large']) {
      await page.locator('.sv-frame').evaluate((el, l) => el.setAttribute('data-zoom', l), level)
      // The tick is a pseudo-element, which has no bounding box: its computed position is in pixels.
      const gaps = await cell.evaluate((el) => {
        /* eslint-disable no-undef -- runs in the browser */
        const tick = getComputedStyle(el, '::after')
        const box = el.getBoundingClientRect()
        const top = box.top + parseFloat(tick.top)
        const left = box.left + parseFloat(tick.left)
        /* eslint-enable no-undef */
        return [...el.querySelectorAll('.sv-peer-mark')].map((mark) => {
          const m = mark.getBoundingClientRect()
          return Math.max(
            top - m.bottom,
            m.top - (top + parseFloat(tick.height)),
            left - m.right,
            m.left - (left + parseFloat(tick.width))
          )
        })
      })
      expect(Math.min(...gaps), `${level} at ${width}px`).toBeGreaterThanOrEqual(0)
    }
  }
})

for (const [name, use, opacity] of [
  [
    'a touch screen hides the key hint until it has focus',
    { hasTouch: true, viewport: { width: 393, height: 659 } },
    '0',
  ],
  ['a mouse screen shows the key hint', { viewport: { width: 1440, height: 900 } }, '1'],
]) {
  test.describe(name, () => {
    test.use(use)

    test('keeping its room either way', async ({ page }) => {
      await page.goto(URL)
      const hint = page.locator('#sv-keys-hint')
      // toBeVisible passes for both: opacity is what hides it.
      await expect(hint).toHaveCSS('opacity', opacity)
      expect((await hint.boundingBox()).height).toBeGreaterThan(10)
      await hint.focus()
      await expect(hint).toHaveCSS('opacity', '1')
    })
  })
}

// An answer of two words (4 and 2 letters), and one of a single word under it.
const wordsBoard = {
  id: 'b1',
  title: 'לוח',
  status: 'published',
  rows: 2,
  cols: 7,
  cells: Array.from({ length: 2 }, () => Array(7).fill({ role: 'open' })),
  placements: [
    ['תפוח עץ', 'פרי מהגן'],
    ['שמש', 'כוכב יום'],
  ].map(([answer, clue], r) => ({
    id: `p${r}`,
    clueCellPos: { r, c: 0 },
    path: Array.from({ length: answer.replace(' ', '').length }, (_, i) => ({ r, c: i + 1 })),
    snapshot: { clue, answer },
  })),
}

for (const [lang, spoken] of [
  ['he', 'אורכי המילים: 4, 2'],
  ['en', 'word lengths: 4, 2'],
]) {
  for (const width of [393, 360]) {
    test(`a clue of several words states their lengths (${lang}, ${width}px)`, async ({ page }) => {
      await page.addInitScript((l) => localStorage.setItem('landing:lang', l), lang)
      await page.route('**/rest/v1/boards*', (route) => route.fulfill({ json: wordsBoard }))
      await page.setViewportSize({ width, height: 659 })
      await page.goto(URL)
      await page.getByRole('button', { name: 'פרי מהגן' }).click()
      const bar = page.locator('.sv-cluebar-text')
      const note = bar.locator('.sv-enum')
      await expect(note).toHaveText('(4, 2)')
      await expect(note).toHaveAttribute('aria-hidden', 'true')
      // Right to left: the first word's length is on the right.
      const [four, two] = await note.evaluate((el) =>
        ['4', '2'].map((digit) => {
          const range = document.createRange() // eslint-disable-line no-undef -- browser
          const at = el.textContent.indexOf(digit)
          range.setStart(el.firstChild, at)
          range.setEnd(el.firstChild, at + 1)
          return range.getBoundingClientRect().x
        })
      )
      expect(four).toBeGreaterThan(two)
      await expect(bar.getByText(spoken)).toHaveAttribute('lang', lang)
      await expect(page.locator('#sv-cell-0-1')).toHaveAttribute('aria-label', new RegExp(`פרי מהגן, ${spoken}`))

      await page.getByRole('button', { name: 'כוכב יום' }).click()
      await expect(bar.locator('[lang="he"]')).toHaveText('כוכב יום')
      await expect(note).toHaveCount(0)
      await expect(page.locator('#sv-cell-1-1')).not.toHaveAttribute('aria-label', /אורכי|word lengths/)
    })
  }
}

test.describe('a game opens with a clue in view', () => {
  // The page's scroll, the grid's, and whether some clue is wholly below the clue bar and inside the grid's box.
  const view = (page) =>
    page.evaluate(() => {
      /* eslint-disable no-undef -- runs in the browser */
      const scroller = document.querySelector('.sv-scroll')
      const bar = document.querySelector('.sv-cluebar')?.getBoundingClientRect()
      const box = scroller?.getBoundingClientRect()
      const clue = [...document.querySelectorAll('.sv-cell--clue')].some((el) => {
        const r = el.getBoundingClientRect()
        return (
          r.top >= bar.bottom - 1 &&
          r.bottom <= window.innerHeight + 1 &&
          r.left >= box.left - 1 &&
          r.right <= box.right + 1
        )
      })
      return { y: window.scrollY, x: scroller?.scrollLeft, clue }
      /* eslint-enable no-undef */
    })

  // The hook runs two frames after the grid appears.
  const settled = async (page) => {
    await expect(page.locator('.sv-grid')).toBeVisible()
    await page.evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))')
  }

  const open = async (page, size, viewport) => {
    await stubSolver(page, { size })
    await page.setViewportSize(viewport)
    await page.goto(URL)
    await settled(page)
  }

  for (const viewport of [
    { width: 393, height: 659 },
    { width: 360, height: 659 },
    { width: 768, height: 659 },
  ]) {
    test(`unused top rows: the page scrolls to the first clue (${viewport.width}px)`, async ({ page }) => {
      await open(page, { rows: 30, cols: 20, skipRows: 20 }, viewport)
      await expect.poll(async () => (await view(page)).clue).toBe(true)
      expect((await view(page)).y).toBeGreaterThan(0)
      await expect(page.locator('.sv-cell.is-cursor')).toHaveCount(0)
      await expect(page.locator('.sv-clue--active')).toHaveCount(0)
    })

    test(`unused right columns: only the grid scrolls (${viewport.width}px)`, async ({ page }) => {
      await open(page, { rows: 20, cols: 40, skipCols: 30 }, viewport)
      await expect.poll(async () => (await view(page)).clue).toBe(true)
      const { x, y } = await view(page)
      expect(x).toBeLessThan(0)
      expect(y).toBe(0)
    })

    test(`a clue at the top right: nothing scrolls (${viewport.width}px)`, async ({ page }) => {
      await open(page, { rows: 20, cols: 20 }, viewport)
      expect(await view(page)).toEqual({ x: 0, y: 0, clue: true })
    })
  }

  test('a page scrolled while the game is loading is left where it is', async ({ page }) => {
    await stubSolver(page, { size: { rows: 30, cols: 20, skipRows: 20 } })
    await page.setViewportSize({ width: 393, height: 300 })
    let load
    const loading = new Promise((done) => (load = done))
    await page.route('**/rest/v1/rpc/get_session', async (route) => {
      await loading
      await route.fallback()
    })
    await page.goto(URL)
    await expect(page.getByRole('contentinfo')).toBeAttached()
    await page.evaluate('document.body.style.minHeight = "2000px"; window.scrollTo({ top: 40, behavior: "instant" })')
    load()
    await settled(page)
    expect((await view(page)).y).toBe(40)
  })

  test('"Play again" from a scrolled page opens the new game with a clue in view', async ({ page }) => {
    // Whichever game is asked for is there: the first one finished, the next one not.
    await stubSolver(page, {
      size: { rows: 30, cols: 20, skipRows: 20 },
      readSession: () => [{ ...session, id: asked, completed_at: asked === SID ? new Date().toISOString() : null }],
    })
    let asked = SID
    await page.route('**/rest/v1/rpc/get_session', async (route) => {
      asked = route.request().postDataJSON()?.p_session_id ?? asked
      await route.fallback()
    })
    await page.route('**/rest/v1/solver_sessions*', (route) => route.fulfill({ status: 201, headers: CORS }))
    // Short, so that the loading page is taller than the screen too and the old scroll position would survive it.
    await page.setViewportSize({ width: 393, height: 300 })
    await page.goto(URL)
    await settled(page)
    // As far down as leaves the menu button on screen, so that the click does not scroll back up.
    const menu = page.getByRole('button', { name: 'תפריט' })
    await menu.evaluate((el) => el.scrollIntoView({ behavior: 'instant' }))
    expect((await view(page)).y).toBeGreaterThan(0)
    await menu.click()
    await page.getByRole('button', { name: 'משחק חדש בתשבץ הזה' }).click()
    await expect(page).not.toHaveURL(new RegExp(SID))
    await settled(page)
    await expect.poll(async () => (await view(page)).clue).toBe(true)
  })
})
