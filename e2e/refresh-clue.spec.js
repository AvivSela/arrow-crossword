import { test, expect } from '@playwright/test'
import { fakeSignIn, stubSupabase, TEST_USER } from './helpers/auth.js'
import { setLang } from './helpers/a11y.js'

const open = { role: 'open' }
const path = [
  { r: 0, c: 1 },
  { r: 0, c: 2 },
  { r: 0, c: 3 },
]
const published = (placements, over) => ({
  id: 'b1',
  owner_id: TEST_USER.id,
  title: 'לוח',
  status: 'published',
  listed: false,
  rows: 1,
  cols: 4,
  cells: [[open, open, open, open]],
  placements,
  updated_at: '2026-01-01T00:00:00Z',
  ...over,
})
const placement = (over) => ({
  id: 'p1',
  clueCellPos: { r: 0, c: 0 },
  path,
  clueId: 'c9',
  snapshot: { clue: 'כוכב יום', answer: 'שמש', length: 3 },
  ...over,
})
const bankRow = (clue) => ({
  id: 'c9',
  clue,
  answer: 'שמש',
  length: 3,
  archived_at: null,
  created_at: '2026-01-02T00:00:00Z',
})
const BUTTON = 'Refresh clue text'

async function load(page, row, bankClue, rpcCalls = []) {
  await fakeSignIn(page)
  await stubSupabase(page, { list: () => ({ body: row }), clues: { GET: () => ({ body: [bankRow(bankClue)] }) } })
  await page.route('**/rest/v1/rpc/refresh_snapshot', async (route) => {
    if (route.request().method() === 'OPTIONS')
      return route.fulfill({
        status: 204,
        headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      })
    rpcCalls.push(JSON.parse(route.request().postData()))
    await route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
      body: 'null',
    })
  })
  await page.goto('/author/b1')
}

test.beforeEach(({ page }) => setLang(page, 'en'))

test('owner sees the button when the bank text differs, and it calls the RPC', async ({ page }) => {
  const calls = []
  await load(page, published([placement()]), 'כוכב החמה', calls)
  await expect(page.getByText('differs from your bank')).toBeVisible()
  await page.getByRole('button', { name: BUTTON }).click()
  await expect.poll(() => calls).toEqual([{ p_board_id: 'b1', p_placement_id: 'p1' }])
})

test('no button when the bank text matches the snapshot', async ({ page }) => {
  await load(page, published([placement()]), 'כוכב יום')
  await expect(page.getByText('This board is published')).toBeVisible()
  await expect(page.getByRole('button', { name: BUTTON })).toHaveCount(0)
})

test('no button for a placement without clueId', async ({ page }) => {
  await load(page, published([placement({ clueId: undefined })]), 'כוכב החמה')
  await expect(page.getByText('This board is published')).toBeVisible()
  await expect(page.getByRole('button', { name: BUTTON })).toHaveCount(0)
})

test('no button when the signed-in user is not the owner', async ({ page }) => {
  await load(page, published([placement()], { owner_id: 'someone-else' }), 'כוכב החמה')
  await expect(page.getByText('This board is published')).toBeVisible()
  await expect(page.getByRole('button', { name: BUTTON })).toHaveCount(0)
})
