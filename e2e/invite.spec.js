// The invite step: shown on a game opened with "open and invite", and on no other way into a game.

import { test, expect } from '@playwright/test'
import { CORS, stubSupabase } from './helpers/auth.js'
import { expectAccessible, setLang } from './helpers/a11y.js'

const open = { role: 'open' }
const BOARD = {
  id: 'b1',
  title: 'לוח',
  status: 'published',
  rows: 1,
  cols: 4,
  cells: [[open, open, open, open]],
  placements: [
    {
      id: 'p1',
      clueCellPos: { r: 0, c: 0 },
      path: [
        { r: 0, c: 1 },
        { r: 0, c: 2 },
        { r: 0, c: 3 },
      ],
      snapshot: { clue: 'כוכב יום', answer: 'שמש', length: 3 },
    },
  ],
}

// The list and the board, and a session store that keeps what the hero inserts.
async function stubGame(page) {
  await stubSupabase(page, {
    list: (req) => ({
      body: req.url().includes('id=eq.')
        ? BOARD
        : [{ id: 'b1', title: BOARD.title, rows: BOARD.rows, cols: BOARD.cols }],
    }),
  })
  const row = (id) => ({
    id,
    board_id: 'b1',
    filled_cells: {},
    pencil_cells: {},
    checked_cells: {},
    revealed_cells: {},
    completed_at: null,
    revision: 0,
  })
  await page.route('**/rest/v1/solver_sessions*', (route) => route.fulfill({ status: 201, headers: CORS }))
  await page.route('**/rest/v1/rpc/get_session', (route) =>
    route.request().method() === 'OPTIONS'
      ? route.fulfill({ status: 204, headers: CORS })
      : route.fulfill({
          status: 200,
          headers: { ...CORS, 'content-type': 'application/json' },
          body: JSON.stringify(row(route.request().postDataJSON().p_session_id)),
        })
  )
}

const dialog = (page) => page.getByRole('dialog')
const grid = (page) => page.getByRole('grid')

for (const [lang, button, title, whatsapp, close, invite] of [
  ['he', 'פותחים תשחץ ומזמינים', 'הזמינו חברים לפתור יחד', 'שליחה בוואטסאפ', 'סגירה', 'הזמינו חברים'],
  ['en', 'Open a puzzle and invite', 'Invite friends to solve together', 'Send on WhatsApp', 'Close', 'Invite friends'],
]) {
  test(`"open and invite" asks to share, once, and focus returns to the invite button (${lang})`, async ({ page }) => {
    await setLang(page, lang)
    await stubGame(page)
    const toWhatsapp = []
    page.context().on('request', (r) => r.url().includes('wa.me') && toWhatsapp.push(r.url()))
    await page.goto('/')
    await page.getByRole('button', { name: button }).click()
    await expect(dialog(page)).toHaveAccessibleName(title)
    const link = dialog(page).getByRole('link', { name: whatsapp })
    await expect(link).toBeFocused()
    expect(await link.getAttribute('href')).toContain(encodeURIComponent(page.url()))
    expect(toWhatsapp).toEqual([])
    await expectAccessible(page)
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toHaveCount(0)
    await expect(page.getByRole('button', { name: invite, exact: true })).toBeFocused()

    await page.reload()
    await expect(grid(page)).toBeVisible()
    await expect(dialog(page)).toHaveCount(0)
  })

  test(`a reload with the dialog open, its close button (${lang})`, async ({ page }) => {
    await setLang(page, lang)
    await stubGame(page)
    await page.goto('/')
    await page.getByRole('button', { name: button }).click()
    await expect(dialog(page)).toBeVisible()
    await dialog(page).getByRole('button', { name: close }).click()
    await expect(dialog(page)).toHaveCount(0)
    await expect(page.getByRole('button', { name: invite, exact: true })).toBeFocused()
  })
}

test('the dialog does not come back on a reload, even when left open', async ({ page }) => {
  await stubGame(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'פותחים תשחץ ומזמינים' }).click()
  await expect(dialog(page)).toBeVisible()
  await page.reload()
  await expect(grid(page)).toBeVisible()
  await expect(dialog(page)).toHaveCount(0)
})

test('"start alone" and a shared link show no dialog', async ({ page }) => {
  await stubGame(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'מתחילים לבד' }).click()
  await expect(grid(page)).toBeVisible()
  await expect(dialog(page)).toHaveCount(0)

  await page.goto('/b/b1/s#22222222-2222-4222-8222-222222222222')
  await expect(grid(page)).toBeVisible()
  await expect(dialog(page)).toHaveCount(0)
})
