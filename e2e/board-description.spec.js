// A board's description: edited in the editor (draft autosave, or set_board_text once published), shown on
// the board page and to moderators. Stubbed: UI and request shape only (supabase/tests/rls-check.sql).

import { test, expect } from '@playwright/test'
import { CORS, fakeSignIn, stubSupabase, TEST_USER } from './helpers/auth.js'
import { expectAccessible, setLang } from './helpers/a11y.js'

const board = (over) => ({
  id: 'b1',
  owner_id: TEST_USER.id,
  title: 'לוח',
  description: 'תיאור הלוח',
  status: 'published',
  listed: false,
  rows: 1,
  cols: 2,
  cells: [[{ role: 'open' }, { role: 'open' }]],
  placements: [],
  updated_at: '2026-01-01T00:00:00Z',
  ...over,
})
const TITLE = 'title'
const DESCRIPTION = 'short description (optional)'
const SAVE = 'Save title and description'

// Answers one RPC and returns the request bodies.
async function stubRpc(page, name, body = null) {
  const calls = []
  await page.route(`**/rest/v1/rpc/${name}`, async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    calls.push(route.request().postDataJSON())
    await route.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  })
  return calls
}

test.beforeEach(({ page }) => setLang(page, 'en'))

test('a draft autosaves its description as one line', async ({ page }) => {
  await fakeSignIn(page)
  const seen = await stubSupabase(page, {
    list: () => ({ body: board({ status: 'draft', description: '' }) }),
    patch: () => ({ body: [{ updated_at: '2026-01-01T00:00:01Z' }] }),
    clues: { GET: () => ({ body: [] }) },
  })
  await page.goto('/author/b1')
  await page.getByLabel(DESCRIPTION).fill('first\nsecond')
  await expect.poll(() => seen.filter((r) => r.method === 'PATCH').at(-1)?.body.description).toBe('first second')
  await expect(page.getByRole('button', { name: SAVE })).toHaveCount(0)
})

test('the owner of a published board saves title and description with set_board_text', async ({ page }) => {
  await fakeSignIn(page)
  await stubSupabase(page, { list: () => ({ body: board() }), clues: { GET: () => ({ body: [] }) } })
  const calls = await stubRpc(page, 'set_board_text')
  await page.goto('/author/b1')
  const save = page.getByRole('button', { name: SAVE })
  await expect(save).toBeDisabled()
  await page.getByLabel(TITLE, { exact: true }).fill('')
  await expect(save).toBeDisabled()
  await page.getByLabel(TITLE, { exact: true }).fill(' New title ')
  await page.getByLabel(DESCRIPTION).fill('New description')
  await expectAccessible(page)
  await save.click()
  await expect.poll(() => calls).toEqual([{ p_board_id: 'b1', p_title: 'New title', p_description: 'New description' }])
})

test("someone else's published board has no save button and disabled fields", async ({ page }) => {
  await fakeSignIn(page)
  await stubSupabase(page, {
    list: () => ({ body: board({ owner_id: 'someone-else' }) }),
    clues: { GET: () => ({ body: [] }) },
  })
  await page.goto('/author/b1')
  await expect(page.getByLabel(DESCRIPTION)).toBeDisabled()
  await expect(page.getByRole('button', { name: SAVE })).toHaveCount(0)
})

test('the board page shows the description under the title', async ({ page }) => {
  await stubSupabase(page, { list: () => ({ body: board() }) })
  await page.goto('/b/b1')
  await expect(page.locator('.lp-desc')).toHaveText('תיאור הלוח')
  await expectAccessible(page)
})

test('the board page leaves out a blank description', async ({ page }) => {
  await stubSupabase(page, { list: () => ({ body: board({ description: '' }) }) })
  await page.goto('/b/b1')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('לוח')
  await expect(page.locator('.lp-desc')).toHaveCount(0)
})

test('a moderator sees the description in the expanded row', async ({ page }) => {
  await fakeSignIn(page)
  await stubSupabase(page)
  await stubRpc(page, 'admin_boards', [board({ reviewed_at: null, published_at: '2026-01-01T00:00:00Z' })])
  await page.goto('/admin')
  await page.getByRole('tabpanel').getByText('לוח', { exact: true }).click()
  await expect(page.locator('.ad-desc')).toHaveText('Description: תיאור הלוח')
})
