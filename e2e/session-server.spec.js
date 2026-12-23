// Checks `stubSessionServer` itself: the solver specs are only as good as how it mirrors the database.
import { test, expect } from '@playwright/test'
import { SUPABASE_URL } from './env.js'
import { CORS, stubSupabase } from './helpers/auth.js'
import { SID, session, stubSessionServer, stubSolver } from './helpers/solver.js'

const URL = `/b/b1/s#${SID}`

// One solver RPC sent from the page, as the app's origin would; status 0 is a network failure or an abort.
const rpc = (page, name, args = {}, { timeout = 5000, id = SID } = {}) =>
  page.evaluate(
    async ([url, body, ms]) => {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(ms),
        })
        return { status: res.status, body: await res.json() }
      } catch {
        return { status: 0 }
      }
    },
    [`${SUPABASE_URL}/rest/v1/rpc/${name}`, { p_session_id: id, ...args }, timeout]
  )

const setCell = (page, key, letter, options) => rpc(page, 'set_cell', { p_key: key, p_letter: letter }, options)
const setPencil = (page, key, letter) => rpc(page, 'set_pencil_cell', { p_key: key, p_letter: letter })
const check = (page, wrong, scope) => rpc(page, 'set_checked_cells', { p_keys: wrong, p_scope: scope })

const setCellCalls = (server) => server.calls.filter((c) => c.rpc === 'set_cell')

async function open(page, options) {
  const server = await stubSessionServer(page, options)
  await page.goto(URL)
  await expect(page.locator('.sv-grid')).toBeVisible()
  await expect.poll(() => !!server.realtime.push).toBe(true)
  return server
}

test('the app saves into the stubbed row, and a friend change reaches it by broadcast', async ({ page }) => {
  const server = await open(page)
  await page.locator('.sv-grid .sv-cell').nth(1).click()
  await page.keyboard.type('ש')
  await expect.poll(() => server.row.filled_cells).toEqual({ '0,1': 'ש' })
  expect(server.row.revision).toBe(1)

  server.friend({ rpc: 'set_cell', args: { p_key: '0,2', p_letter: 'מ' } })
  await expect(page.locator('.sv-letter')).toHaveText(['ש', 'מ'])
  expect(server.row.revision).toBe(2)
})

test('a Check that finds a right letter, which the app announces over the socket, is served', async ({ page }) => {
  const server = await open(page)
  await page.locator('.sv-grid .sv-cell').nth(1).click()
  await page.keyboard.type('ש')
  await page.locator('.sv-grid .sv-cell').nth(1).click()
  await page.getByRole('button', { name: 'בדיקה', exact: true }).click()
  await page.getByRole('group', { name: 'בדיקה' }).getByRole('button').first().click()
  await expect.poll(() => server.calls.map((c) => c.rpc)).toContain('set_checked_cells')
  server.friend({ rpc: 'set_cell', args: { p_key: '0,2', p_letter: 'מ' } })
  await expect(page.locator('.sv-letter')).toHaveText(['ש', 'מ'])
})

test('a session deleted while the page is open shows as not found on the next rejoin', async ({ page }) => {
  const server = await open(page)
  server.remove()
  server.drop()
  await expect(page.getByText('המשחק לא נמצא.')).toBeVisible({ timeout: 15000 })
})

test('the writes change the row as the SQL does', async ({ page }) => {
  const server = await open(page, { row: { pencil_cells: { '0,1': 'א' }, checked_cells: { '0,1': true } } })

  // A pen write drops the cell's pencil letter and mark; an empty one erases.
  expect(await setCell(page, '0,1', 'ש')).toEqual({ status: 200, body: null })
  expect(server.row).toMatchObject({ filled_cells: { '0,1': 'ש' }, pencil_cells: {}, checked_cells: {} })
  await setCell(page, '0,1', '')
  expect(server.row).toMatchObject({ filled_cells: {}, revision: 2 })

  // A pencil write over a pen letter is ignored: success, no new revision.
  await setCell(page, '0,1', 'ש')
  expect(await setPencil(page, '0,1', 'ב')).toEqual({ status: 200, body: null })
  expect(server.row).toMatchObject({ pencil_cells: {}, revision: 3 })
  await setPencil(page, '0,2', 'ב')
  await setPencil(page, '0,3', 'ג')
  await setPencil(page, '0,3', '')
  expect(server.row).toMatchObject({ pencil_cells: { '0,2': 'ב' }, revision: 6 })

  // A check replaces the marks within its scope only.
  await check(page, ['0,1', '0,3'], ['0,1', '0,3'])
  await check(page, ['0,2'], ['0,1', '0,2'])
  expect(server.row.checked_cells).toEqual({ '0,2': true, '0,3': true })

  await rpc(page, 'mark_completed')
  const done = server.row
  expect(done.completed_at).not.toBeNull()
  // A completed session ignores every write.
  await setCell(page, '0,1', '')
  await setPencil(page, '0,3', 'ג')
  await check(page, [], ['0,2', '0,3'])
  await rpc(page, 'mark_completed')
  expect(server.row).toEqual(done)
  expect((await rpc(page, 'get_session')).body).toEqual([done])
})

test('bad input is rejected, and another session id touches nothing', async ({ page }) => {
  const server = await open(page)
  const rejected = { status: 400, body: { code: 'P0001' } }
  expect(await setCell(page, 'x', 'ש')).toMatchObject(rejected)
  expect(await setCell(page, '0,1', 'שמ')).toMatchObject(rejected)
  expect(await setPencil(page, '0,1000', 'ש')).toMatchObject(rejected)
  expect(await check(page, ['x'], ['0,1'])).toMatchObject(rejected)
  const other = { id: '22222222-2222-4222-8222-222222222222' }
  expect((await setCell(page, '0,1', 'ש', other)).status).toBe(200)
  expect((await rpc(page, 'get_session', {}, other)).body).toEqual([])
  expect(server.row).toEqual(session)
})

test('only applied writes are broadcast', async ({ page }) => {
  const server = await open(page, { row: { filled_cells: { '0,1': 'ש' } } })
  const sent = []
  const push = server.realtime.push
  server.realtime.push = (payload) => {
    sent.push(payload)
    push(payload)
  }
  await setPencil(page, '0,1', 'ב')
  await setCell(page, '0,2', 'מ')
  expect(sent).toEqual([
    {
      filled_cells: { '0,1': 'ש', '0,2': 'מ' },
      pencil_cells: {},
      checked_cells: {},
      completed_at: null,
      revision: 1,
    },
  ])
  await expect(page.locator('.sv-letter')).toHaveText(['ש', 'מ'])
})

test('fail answers an error for the given number of calls, with or without applying the write', async ({ page }) => {
  const server = await open(page)

  server.fail('set_cell', { times: 2 })
  expect(await setCell(page, '0,1', 'ש')).toMatchObject({ status: 500, body: { code: 'P0001' } })
  expect((await setCell(page, '0,1', 'ש')).status).toBe(500)
  expect(server.row).toEqual(session)
  expect((await setCell(page, '0,1', 'ש')).status).toBe(200)

  // A lost response: the write lands, the caller sees a network failure.
  server.fail('set_cell', { status: 0, applied: true })
  expect(await setCell(page, '0,2', 'מ')).toEqual({ status: 0 })
  expect(server.row.filled_cells).toEqual({ '0,1': 'ש', '0,2': 'מ' })

  server.fail('get_session', { status: 400, code: '42703', times: Infinity })
  expect(await rpc(page, 'get_session')).toMatchObject({ status: 400, body: { code: '42703' } })
  expect((await rpc(page, 'get_session')).status).toBe(400)
  server.fail('get_session', { times: 0 })
  expect((await rpc(page, 'get_session')).status).toBe(200)

  expect(setCellCalls(server).map((c) => c.args.p_key)).toEqual(['0,1', '0,1', '0,1', '0,2'])
})

test('a held write is applied only on release, even if its caller gave up', async ({ page }) => {
  const server = await open(page)
  const asked = () => setCellCalls(server).length

  server.hold('set_cell', { times: 1 })
  expect(await setCell(page, '0,1', 'ש', { timeout: 300 })).toEqual({ status: 0 })
  // Only one call was to be held: the next goes through.
  expect((await setCell(page, '0,2', 'מ')).status).toBe(200)
  expect(server.row.filled_cells).toEqual({ '0,2': 'מ' })
  server.release('set_cell')
  await expect.poll(() => server.row.filled_cells).toEqual({ '0,1': 'ש', '0,2': 'מ' })

  server.hold('set_cell')
  // Neither solves the board, or the app would stamp it and add a revision.
  const held = [setCell(page, '0,3', 'ג'), setCell(page, '0,3', 'ת')]
  await expect.poll(asked).toBe(4)
  expect(server.row.revision).toBe(2)
  server.release('set_cell')
  expect((await Promise.all(held)).map((r) => r.status)).toEqual([200, 200])
  expect(server.row.revision).toBe(4)
  expect((await setCell(page, '0,1', '')).status).toBe(200)
})

test('drop closes the socket; the app rejoins and reads what it missed', async ({ page }) => {
  const server = await open(page, { holdJoin: true })
  // The first join's read must be over before the drop, or it could be what brings the friend's letter.
  const sent = page.waitForRequest((r) => r.url().endsWith('/rpc/get_session') && r.method() === 'POST')
  server.realtime.join()
  await (await (await sent).response()).finished()

  server.drop()
  expect(server.realtime.push).toBeNull()
  server.friend({ rpc: 'set_cell', args: { p_key: '0,1', p_letter: 'ש' } })

  await expect.poll(() => !!server.realtime.push, { timeout: 15_000 }).toBe(true)
  await expect(page.locator('.sv-letter')).toHaveCount(0)
  server.realtime.join()
  await expect(page.locator('.sv-letter')).toHaveText(['ש'])
})

// The dummy host does not resolve, so the socket opens only if a stub answers it.
for (const [name, stub] of Object.entries({ stubSupabase, stubSolver })) {
  test(`${name} keeps the realtime socket off the network`, async ({ page }) => {
    await stub(page)
    await page.goto('/privacy')
    const outcome = await page.evaluate(
      (url) =>
        new Promise((resolve) => {
          const socket = new WebSocket(url)
          socket.onopen = () => resolve('open')
          socket.onerror = () => resolve('error')
        }),
      `${SUPABASE_URL.replace('https', 'wss')}/realtime/v1/websocket`
    )
    expect(outcome).toBe('open')
  })
}

test('coming back before the old channel has left still receives letters and the roster', async ({ page }) => {
  const server = await open(page, { holdLeave: true })
  // The list page reads an array of boards; the stub answers with the one board, which crashes the page.
  await page.route('**/rest/v1/boards*', (route) =>
    route.request().method() === 'GET' && !route.request().url().includes('id=eq.')
      ? route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/json' }, body: '[]' })
      : route.fallback()
  )
  // StrictMode's double mount has already left once.
  const left = server.realtime.leaves.length
  await page.getByRole('button', { name: 'תפריט' }).click()
  await page.getByRole('link', { name: 'חזרה לתשבצים' }).click()
  await expect(page).toHaveURL(/\/play$/)
  // The URL changes before React renders the new page: going back that early would never unmount the solver.
  await expect(page.locator('.sv-grid')).toHaveCount(0)
  await expect.poll(() => server.realtime.leaves.length).toBeGreaterThan(left)

  const before = server.realtime.joins
  // The leaves are still unanswered.
  await page.goBack()
  await expect(page.locator('.sv-grid')).toBeVisible()
  await expect.poll(() => server.realtime.joins - before, { timeout: 5000 }).toBeGreaterThan(0)
  server.realtime.leaves.forEach((answer) => answer())

  await expect.poll(() => !!server.realtime.push).toBe(true)
  server.friend({ rpc: 'set_cell', args: { p_key: '0,2', p_letter: 'מ' } })
  await expect(page.locator('.sv-letter')).toHaveText(['מ'])
  await expect.poll(() => !!server.realtime.presence).toBe(true)
  server.realtime.presence({ friend: { metas: [{ phx_ref: 'r1', clientId: 'friend', name: 'דנה' }] } })
  await expect(page.getByText('דנה')).toBeVisible()
})

test.describe('what a broadcast may change', () => {
  const reads = (server) => server.calls.filter((c) => c.rpc === 'get_session').length
  const letters = (page) => page.locator('.sv-letter')
  const errorsOf = (page) => {
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    return errors
  }

  const states = {
    'letters at a later revision': { filled_cells: { '0,1': 'ש', '0,2': 'מ', '0,3': 'ש' }, revision: 999 },
    'a completion time': { completed_at: '2026-01-01T00:00:00Z', revision: 999 },
    'no cell maps': { filled_cells: null, pencil_cells: null, checked_cells: null, revision: 999 },
    'no payload': null,
  }
  for (const [name, state] of Object.entries(states)) {
    test(`a state message carrying ${name} changes nothing, and play goes on`, async ({ page }) => {
      const errors = errorsOf(page)
      const server = await open(page)
      const before = reads(server)
      server.realtime.push(state && { ...session, ...state })
      await expect.poll(() => reads(server)).toBeGreaterThan(before)
      await expect(letters(page)).toHaveCount(0)
      await expect(page.getByRole('dialog')).toHaveCount(0)

      await page.locator('.sv-grid .sv-cell').nth(1).click()
      await page.keyboard.type('ש')
      await expect.poll(() => server.row.filled_cells).toEqual({ '0,1': 'ש' })
      server.friend({ rpc: 'set_cell', args: { p_key: '0,2', p_letter: 'מ' } })
      await expect(letters(page)).toHaveText(['ש', 'מ'])
      expect(errors).toEqual([])
    })
  }

  test('a flash never shows on a wrong letter, and a malformed one is ignored', async ({ page }) => {
    const errors = errorsOf(page)
    const server = await open(page, { row: { filled_cells: { '0,1': 'ש', '0,2': 'ת' } } })
    await expect(letters(page)).toHaveCount(2)
    for (const payload of [null, {}, { keys: null }, { keys: 'x' }, { keys: [null] }]) server.realtime.flash(payload)
    server.realtime.flash({ keys: ['0,1', '0,2'] })
    await expect(page.locator('.is-right')).toHaveCount(1)
    await expect(page.locator('.sv-grid .sv-cell').nth(1)).toHaveClass(/is-right/)
    expect(errors).toEqual([])
  })
})
