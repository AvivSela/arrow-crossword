// Catalog moderation (/admin) with stubbed functions: UI and request shape only, not who may call them
// (supabase/tests/rls-check.sql).

import { test, expect } from '@playwright/test'
import { CORS, fakeSignIn, stubSupabase } from './helpers/auth.js'
import { expectAccessible, setLang } from './helpers/a11y.js'

const SEEN_AT = '2026-12-01T10:00:00.123456+00:00'

const board = (id, title, extra) => ({
  id,
  title,
  rows: 5,
  cols: 7,
  status: 'published',
  listed: false,
  published_at: '2026-11-01T00:00:00+00:00',
  reviewed_at: null,
  updated_at: SEEN_AT,
  placements: [{ id: 'p1', snapshot: { clue: `clue of ${id}`, answer: 'שמש' } }],
  owner_short: 'abcd1234',
  ...extra,
})
const NEWER = board('new', 'Newer waiting board', { published_at: '2026-11-20T00:00:00+00:00' })
const OLDER = board('old', 'Changed listed board with a very long title that has to wrap on a phone', {
  listed: true,
})
const LISTED = board('done', 'Reviewed listed board', {
  listed: true,
  reviewed_at: SEEN_AT,
  published_at: '2026-10-01T00:00:00+00:00',
})
const REMOVED = board('gone', 'Removed board', {
  status: 'removed',
  reviewed_at: SEEN_AT,
  published_at: '2026-09-01T00:00:00+00:00',
  owner_short: null,
})
const BOARDS = [NEWER, REMOVED, LISTED, OLDER]

// Answers the two functions. Returns the request bodies of admin_moderate.
async function stubAdmin(page, { list = () => ({ body: BOARDS }), moderate = () => ({ body: null }) } = {}) {
  await stubSupabase(page)
  const decisions = []
  const rpc = (name, handler) =>
    page.route(`**/rest/v1/rpc/${name}`, async (route) => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
      const { status = 200, body, total } = handler(route.request())
      await route.fulfill({
        status,
        headers: {
          ...CORS,
          'content-type': 'application/json',
          ...(total && {
            'content-range': `0-${body.length - 1}/${total}`,
            'access-control-expose-headers': 'content-range',
          }),
        },
        body: JSON.stringify(body),
      })
    })
  await rpc('admin_boards', list)
  await rpc('admin_moderate', (req) => {
    decisions.push(req.postDataJSON())
    return moderate(req)
  })
  return decisions
}

async function open(page, handlers) {
  await fakeSignIn(page)
  const decisions = await stubAdmin(page, handlers)
  await page.goto('/admin')
  return decisions
}

const panel = (page) => page.getByRole('tabpanel')
const rows = (page) => panel(page).locator('li.ad-row')
const expand = (page, title) => panel(page).getByText(title, { exact: true }).click()
const row = (page, title) => rows(page).filter({ hasText: title })
const buttons = (page, title) => row(page, title).getByRole('button')

test.describe.configure({ mode: 'parallel' })
test.beforeEach(({ page }) => setLang(page, 'en'))

test('signed out: a sign-in prompt and no request', async ({ page }) => {
  let asked = 0
  await stubAdmin(page, { list: () => ({ body: (asked++, []) }) })
  await page.goto('/admin')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in to continue.')
  await expect(page.getByRole('main').getByRole('button', { name: 'Sign in with Google' })).toBeVisible()
  await page.waitForLoadState('networkidle')
  expect(asked).toBe(0)
})

test('not a moderator: not found', async ({ page }) => {
  await open(page, { list: () => ({ status: 403, body: { code: '42501', message: 'not a moderator' } }) })
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found.')
  await expect(page.getByRole('tab')).toHaveCount(0)
})

test('a load error offers a retry', async ({ page }) => {
  let failing = true
  await open(page, {
    list: () => (failing ? { status: 500, body: { message: 'stubbed failure' } } : { body: BOARDS }),
  })
  await expect(page.getByRole('heading', { level: 1 })).toHaveText("Couldn't load the boards.")
  failing = false
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(rows(page)).toHaveCount(2)
})

test('empty lists say so', async ({ page }) => {
  await open(page, { list: () => ({ body: [] }) })
  await expect(page.getByRole('tab', { name: 'Queue (0)' })).toBeVisible()
  await expect(panel(page)).toHaveText('Nothing is waiting for review.')
  await page.getByRole('tab', { name: 'All boards' }).click()
  await expect(panel(page)).toHaveText('No published boards yet.')
})

test('the queue holds the unreviewed boards, oldest first; all boards are newest first', async ({ page }) => {
  await open(page)
  await expect(page.getByRole('tab', { selected: true })).toHaveText('Queue (2)')
  await expect(rows(page).locator('.ad-title')).toHaveText([OLDER.title, NEWER.title])
  await page.getByRole('tab', { name: 'All boards' }).click()
  await expect(rows(page).locator('.ad-title')).toHaveText([NEWER.title, OLDER.title, LISTED.title, REMOVED.title])
  await expect(row(page, REMOVED.title)).toContainText('removed')
  await expect(row(page, REMOVED.title)).toContainText('Author none')
})

test('a row expands to its clues, the board link and the actions its state allows', async ({ page }) => {
  await open(page)
  await expect(page.getByText('clue of new')).toBeHidden()
  await expand(page, NEWER.title)
  await expect(row(page, NEWER.title)).toContainText('clue of new')
  await expect(row(page, NEWER.title)).toContainText('שמש')
  await expect(row(page, NEWER.title).getByRole('link', { name: 'Open board page' })).toHaveAttribute('href', '/b/new')
  await expect(buttons(page, NEWER.title)).toHaveText(['List', 'Keep unlisted', 'Take down'])
  await expand(page, OLDER.title)
  await expect(buttons(page, OLDER.title)).toHaveText(['Keep listed', 'Unlist', 'Take down'])

  await page.getByRole('tab', { name: 'All boards' }).click()
  await expand(page, LISTED.title)
  await expect(buttons(page, LISTED.title)).toHaveText(['Unlist', 'Take down'])
  await expand(page, REMOVED.title)
  await expect(row(page, REMOVED.title)).toContainText('clue of gone')
  await expect(buttons(page, REMOVED.title)).toHaveCount(0)
  await expect(row(page, REMOVED.title).getByRole('link')).toHaveCount(0)
})

for (const [label, action] of [
  ['List', 'list'],
  ['Keep unlisted', 'unlist'],
]) {
  test(`${label} sends the board as seen, then the list is fetched again`, async ({ page }) => {
    let boards = BOARDS
    const decisions = await open(page, {
      list: () => ({ body: boards }),
      moderate: () => {
        boards = [REMOVED, LISTED, OLDER]
        return { body: null }
      },
    })
    await expand(page, NEWER.title)
    await row(page, NEWER.title).getByRole('button', { name: label, exact: true }).click()
    await expect(rows(page)).toHaveCount(1)
    await expect(page.getByRole('tab', { selected: true })).toHaveText('Queue (1)')
    await expect(panel(page)).toBeFocused()
    expect(decisions).toEqual([{ p_board_id: 'new', p_action: action, p_seen_updated_at: SEEN_AT }])
  })
}

test('take-down needs the confirmation', async ({ page }) => {
  const decisions = await open(page)
  await expand(page, NEWER.title)
  const takeDown = row(page, NEWER.title).getByRole('button', { name: 'Take down' })
  await takeDown.click()
  await expect(row(page, NEWER.title)).toContainText('its likes are deleted for good')
  await expect(row(page, NEWER.title).getByRole('button', { name: 'Cancel' })).toBeFocused()
  await row(page, NEWER.title).getByRole('button', { name: 'Cancel' }).click()
  await expect(takeDown).toBeFocused()
  expect(decisions).toEqual([])
  await takeDown.click()
  await takeDown.click()
  await expect.poll(() => decisions.map((d) => d.p_action)).toEqual(['remove'])
})

test('a stale board says so and offers to reload the list', async ({ page }) => {
  let boards = BOARDS
  await open(page, {
    list: () => ({ body: boards }),
    moderate: () => ({ status: 400, body: { code: 'P0001', message: 'the board changed; reload' } }),
  })
  await expand(page, NEWER.title)
  await row(page, NEWER.title).getByRole('button', { name: 'List', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('The board changed since this list was loaded.')
  boards = [{ ...NEWER, listed: true }]
  await page.getByRole('button', { name: 'Reload the list' }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(panel(page)).toBeFocused()
  await expect(buttons(page, NEWER.title)).toHaveText(['Keep listed', 'Unlist', 'Take down'])
})

test('a failed reload keeps the list, and the decision is not reported as lost', async ({ page }) => {
  let failing = false
  await open(page, {
    list: () => (failing ? { status: 500, body: { message: 'stubbed failure' } } : { body: BOARDS }),
    moderate: () => ((failing = true), { body: null }),
  })
  await expand(page, NEWER.title)
  await row(page, NEWER.title).getByRole('button', { name: 'List', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText("Couldn't reload the list")
  await expect(rows(page)).toHaveCount(2)
  const reload = page.getByRole('button', { name: 'Reload the list' })
  await reload.click()
  await expect(reload).toBeFocused()
  failing = false
  await reload.click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(panel(page)).toBeFocused()
})

test('an older reload that arrives last is ignored', async ({ page }) => {
  await fakeSignIn(page)
  await stubAdmin(page)
  let calls = 0
  let release
  const held = new Promise((resolve) => (release = resolve))
  let decided = 0
  await page.route('**/rest/v1/rpc/admin_boards', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    // the load after the first decision still holds the second board, and is answered last
    const first = decided === 1 && !calls++
    const body = decided === 0 ? BOARDS : first ? [OLDER] : []
    if (first) await held
    await route.fulfill({ headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(body) })
  })
  page.on('request', (r) => r.method() === 'POST' && r.url().endsWith('/admin_moderate') && decided++)
  await page.goto('/admin')
  await expand(page, NEWER.title)
  await expand(page, OLDER.title)
  await row(page, NEWER.title).getByRole('button', { name: 'List', exact: true }).click()
  await expect.poll(() => calls).toBe(1)
  await row(page, OLDER.title).getByRole('button', { name: 'Unlist' }).click()
  await expect(rows(page)).toHaveCount(0)
  const late = page.waitForResponse('**/rest/v1/rpc/admin_boards')
  release()
  await late
  await page.waitForLoadState('networkidle')
  await expect(rows(page)).toHaveCount(0)
})

test('a cut-off list says how much was loaded', async ({ page }) => {
  await open(page, { list: () => ({ body: BOARDS, total: 1200 }) })
  await expect(page.getByRole('status').filter({ hasText: 'Only 4 of 1200 boards' })).toBeVisible()
})

test('a stale error goes once another tab has reloaded the board', async ({ page }) => {
  let boards = BOARDS
  let stale = true
  await open(page, {
    list: () => ({ body: boards }),
    moderate: () => {
      if (stale) return ((stale = false), { status: 400, body: { message: 'the board changed; reload' } })
      boards = [{ ...NEWER, updated_at: '2026-12-02T00:00:00+00:00' }]
      return { body: null }
    },
  })
  await expand(page, NEWER.title)
  await row(page, NEWER.title).getByRole('button', { name: 'List', exact: true }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await page.getByRole('tab', { name: 'All boards' }).click()
  await expand(page, NEWER.title)
  await row(page, NEWER.title).getByRole('button', { name: 'List', exact: true }).click()
  await page.getByRole('tab', { name: /Queue/ }).click()
  await expect(rows(page)).toHaveCount(1)
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('a failed action shows the server message and can be tried again', async ({ page }) => {
  await open(page, { moderate: () => ({ status: 500, body: { message: 'stubbed failure' } }) })
  await expand(page, NEWER.title)
  const list = row(page, NEWER.title).getByRole('button', { name: 'List', exact: true })
  await list.click()
  await expect(page.getByRole('alert')).toContainText('stubbed failure')
  await expect(list).toBeEnabled()
  await expect(list).toBeFocused()
})

test('a broken board still expands and can be taken down', async ({ page }) => {
  const broken = board('bad', 'Broken board', {
    placements: [null, 7, { path: 'zzz', clueCellPos: null }, { snapshot: { clue: { nested: true } } }],
  })
  const decisions = await open(page, { list: () => ({ body: [broken, board('empty', 'Empty', { placements: {} })] }) })
  await expand(page, broken.title)
  await expect(row(page, broken.title).locator('.ad-clues li')).toHaveCount(4)
  await row(page, broken.title).getByRole('button', { name: 'Take down' }).click()
  await row(page, broken.title).getByRole('button', { name: 'Take down' }).click()
  await expect.poll(() => decisions.map((d) => d.p_board_id)).toEqual(['bad'])
  await expand(page, 'Empty')
  await expect(row(page, 'Empty')).toContainText('This board has no clues.')
})

for (const lang of ['he', 'en']) {
  test(`${lang}: accessible and fits a 320px phone, rows open and confirming`, async ({ page }) => {
    await setLang(page, lang)
    await open(page)
    await rows(page).first().locator('summary').click()
    await rows(page)
      .first()
      .getByRole('button', { name: lang === 'he' ? 'הסרת הלוח' : 'Take down' })
      .click()
    await expectAccessible(page)
  })
}

const tab = (page, name) => page.getByRole('tab', { name, exact: true })

for (const [lang, names, next, previous] of [
  ['he', ['ממתינים (2)', 'כל הלוחות'], 'ArrowLeft', 'ArrowRight'],
  ['en', ['Queue (2)', 'All boards'], 'ArrowRight', 'ArrowLeft'],
]) {
  test(`the tabs by keyboard (${lang})`, async ({ page }) => {
    await setLang(page, lang)
    await open(page)
    const queue = tab(page, names[0])
    const all = tab(page, names[1])
    // The first tab is at the start of the line: the right in Hebrew.
    const [first, second] = [await queue.boundingBox(), await all.boundingBox()]
    expect(first.x > second.x).toBe(lang === 'he')

    const expectSelected = async (on, off) => {
      await expect(on).toBeFocused()
      await expect(on).toHaveAttribute('aria-selected', 'true')
      await expect(on).toHaveAttribute('tabindex', '0')
      await expect(off).toHaveAttribute('aria-selected', 'false')
      await expect(off).toHaveAttribute('tabindex', '-1')
      await expect(panel(page)).toHaveAttribute('id', await on.getAttribute('aria-controls'))
    }
    await queue.focus()
    await expectSelected(queue, all)
    await page.keyboard.press(next)
    await expectSelected(all, queue)
    await page.keyboard.press(previous)
    await expectSelected(queue, all)
    await page.keyboard.press('End')
    await expectSelected(all, queue)
    await page.keyboard.press('Home')
    await expectSelected(queue, all)
    await page.keyboard.press('Tab')
    await expect(panel(page)).toBeFocused()
    await all.click()
    await expectSelected(all, queue)
  })
}

test('tabs leave modified keys to the browser', async ({ page }) => {
  await open(page)
  const queue = tab(page, 'Queue (2)')
  await queue.focus()
  const combos = ['Alt', 'Control', 'Meta'].flatMap((m) => ['ArrowLeft', 'ArrowRight', 'End'].map((k) => `${m}+${k}`))
  for (const combo of combos) {
    // Dispatched on the tab itself, so no real browser shortcut runs.
    const [modifier, key] = combo.split('+')
    const prevented = await queue.evaluate(
      (el, init) => {
        // eslint-disable-next-line no-undef -- the callback runs in the browser
        return !el.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true }))
      },
      { key, [`${modifier === 'Control' ? 'ctrl' : modifier.toLowerCase()}Key`]: true }
    )
    expect(prevented, combo).toBe(false)
    await expect(queue, combo).toHaveAttribute('aria-selected', 'true')
    await expect(queue, combo).toBeFocused()
  }
})

test('forced colours: the selected tab is still marked', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' })
  await open(page)
  const queue = tab(page, 'Queue (2)')
  const all = tab(page, 'All boards')
  await expect(queue).toHaveCSS('text-decoration-line', 'underline')
  await expect(all).toHaveCSS('text-decoration-line', 'none')
  await all.click()
  await expect(all).toHaveCSS('text-decoration-line', 'underline')
  await expect(queue).toHaveCSS('text-decoration-line', 'none')
})
