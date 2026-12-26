// Solver writes that fail: they are queued and retried, and the player is told what could not be kept.
import { test, expect } from '@playwright/test'
import { SID, stubSessionServer } from './helpers/solver.js'
import { expectAccessible, setLang } from './helpers/a11y.js'

const SAVE_FAILED = 'לא הצלחנו לשמור'
const RETRYING = 'ממשיכים לנסות'
const REJECTED = 'והוא בוטל'
const OVERWRITTEN = 'המשבצת השתנתה'
const FINISHED = 'המשחק כבר הסתיים'
const CHECK_FAILED = 'תוצאת הבדיקה'

// The board's answer is שמש, in cells 0,1 to 0,3: this row is one letter short of it.
const ALMOST = { filled_cells: { '0,1': 'ש', '0,2': 'מ' } }
const SOLVED = { '0,1': 'ש', '0,2': 'מ', '0,3': 'ש' }

// Opens the session with the first join's read already over, so no later retry can be its doing.
async function open(page, options) {
  const server = await stubSessionServer(page, { ...options, holdJoin: true })
  await page.goto(`/b/b1/s#${SID}`)
  await expect(page.locator('.sv-grid')).toBeVisible()
  await expect.poll(() => !!server.realtime.join).toBe(true)
  const read = page.waitForRequest((r) => r.url().endsWith('/rpc/get_session') && r.method() === 'POST')
  server.realtime.join()
  await (await (await read).response()).finished()
  return server
}

const cell = (page, n) => page.locator('.sv-grid .sv-cell').nth(n)
const letters = (page) => page.locator('.sv-letter')
const alert = (page) => page.getByRole('alert')
const dialog = (page) => page.getByRole('dialog')
const dismiss = (page) => page.getByRole('button', { name: 'סגירה' })
const calls = (server, rpc) => server.calls.filter((c) => c.rpc === rpc)
const sent = (server, rpc) => calls(server, rpc).map((c) => c.args.p_letter)

async function type(page, n, letter) {
  await cell(page, n).click()
  await page.keyboard.type(letter)
}

const togglePencil = (page) => page.getByRole('button', { name: 'עיפרון' }).click()

// The browser's word that the network is back.
// eslint-disable-next-line no-undef -- the callback runs in the browser
const comeOnline = (page) => page.evaluate(() => window.dispatchEvent(new Event('online')))

async function useMenu(page, menu, scope) {
  await page.getByRole('button', { name: menu, exact: true }).click()
  await page.getByRole('group', { name: menu }).getByRole('button', { name: scope }).click()
}

async function expectNotFinished(page, server) {
  expect(calls(server, 'mark_completed')).toEqual([])
  await expect(dialog(page)).toHaveCount(0)
}

// The solved dialog is up and the row is stamped; `timeout` is for the dialog.
async function expectFinished(page, server, { timeout } = {}) {
  await expect(dialog(page)).toBeVisible({ timeout })
  await expect.poll(() => server.row.completed_at).not.toBeNull()
}

test('a letter that failed to save is retried, and the warning goes once it is saved', async ({ page }) => {
  const server = await open(page)
  server.fail('set_cell')
  await type(page, 1, 'ש')
  await expect(alert(page)).toContainText(RETRYING)
  await expect.poll(() => server.row.filled_cells).toEqual({ '0,1': 'ש' })
  await expect(alert(page)).toHaveCount(0)
  await expect(letters(page)).toHaveText(['ש'])
})

test('a throttled save says so, keeps the letter and saves it once allowed', async ({ page }) => {
  const server = await open(page)
  server.fail('set_cell', { status: 429, code: 'PT429', times: Infinity })
  await type(page, 1, 'ש')
  await expect(alert(page)).toContainText('יותר מדי שינויים')
  await expect(letters(page)).toHaveText(['ש'])
  server.fail('set_cell', { times: 0 })
  await comeOnline(page)
  await expect.poll(() => server.row.filled_cells).toEqual({ '0,1': 'ש' })
  await expect(alert(page)).toHaveCount(0)
})

test('a failed letter is still reported after a later one saves, and is then saved too', async ({ page }) => {
  const server = await open(page)
  server.fail('set_cell')
  // Holds the retry round, so the first letter stays unsaved while the second one saves.
  server.hold('get_session')
  await type(page, 1, 'ש')
  await expect(alert(page)).toContainText(SAVE_FAILED)
  await type(page, 2, 'מ')
  await expect.poll(() => server.row.filled_cells).toEqual({ '0,2': 'מ' })
  await expect(alert(page)).toContainText(SAVE_FAILED)
  server.release('get_session')
  await expect.poll(() => server.row.filled_cells).toEqual({ '0,1': 'ש', '0,2': 'מ' })
  await expect(alert(page)).toHaveCount(0)
})

test("a failed letter stays when a friend's change to another cell arrives", async ({ page }) => {
  const server = await open(page)
  server.fail('set_cell', { times: Infinity })
  await type(page, 1, 'ש')
  await expect(alert(page)).toContainText(SAVE_FAILED)
  server.friend({ rpc: 'set_cell', args: { p_key: '0,3', p_letter: 'ג' } })
  await expect(letters(page).filter({ hasText: 'ג' })).toBeVisible()
  await expect(letters(page)).toHaveText(['ש', 'ג'])
  server.fail('set_cell', { times: 0 })
  await expect.poll(() => server.row.filled_cells, { timeout: 15_000 }).toEqual({ '0,1': 'ש', '0,3': 'ג' })
})

test('a letter whose erase failed does not reappear when a broadcast arrives', async ({ page }) => {
  const server = await open(page, { row: { filled_cells: { '0,1': 'ש' } } })
  server.fail('set_cell', { times: Infinity })
  await cell(page, 1).click()
  await page.keyboard.press('Backspace')
  await expect(alert(page)).toContainText(SAVE_FAILED)
  server.friend({ rpc: 'set_cell', args: { p_key: '0,3', p_letter: 'ג' } })
  await expect(letters(page).filter({ hasText: 'ג' })).toBeVisible()
  await expect(letters(page)).toHaveText(['ג'])
  server.fail('set_cell', { times: 0 })
  await expect.poll(() => server.row.filled_cells, { timeout: 15_000 }).toEqual({ '0,3': 'ג' })
})

test('a failed pencil letter stays through a broadcast and is retried', async ({ page }) => {
  const server = await open(page)
  server.fail('set_pencil_cell', { times: Infinity })
  await togglePencil(page)
  await type(page, 1, 'ש')
  await expect(alert(page)).toContainText(SAVE_FAILED)
  server.friend({ rpc: 'set_cell', args: { p_key: '0,3', p_letter: 'ג' } })
  await expect(letters(page)).toHaveText(['ג'])
  await expect(page.locator('.sv-pencil')).toHaveText(['ש'])
  server.fail('set_pencil_cell', { times: 0 })
  await expect.poll(() => server.row.pencil_cells, { timeout: 15_000 }).toEqual({ '0,1': 'ש' })
  await expect(alert(page)).toHaveCount(0)
})

test('when the final letter fails, the game is finished only after the retry saves it', async ({ page }) => {
  const server = await open(page, { row: ALMOST })
  server.fail('set_cell', { times: Infinity })
  await type(page, 3, 'ש')
  await expect(alert(page)).toContainText(SAVE_FAILED)
  await expectNotFinished(page, server)
  server.fail('set_cell', { times: 0 })
  await expectFinished(page, server, { timeout: 15_000 })
  expect(server.row.filled_cells).toEqual(SOLVED)
})

test('when one of the writes of a Reveal fails, the game is finished only after the retry saves it', async ({
  page,
}) => {
  const server = await open(page)
  server.fail('reveal_cell')
  // Holds the retry round, so the unsaved letter stays unsaved while we look.
  server.hold('get_session')
  await cell(page, 1).click()
  await useMenu(page, 'חשיפה', 'מילה')
  await page.getByRole('button', { name: 'לחשוף', exact: true }).click()
  await expect(alert(page)).toContainText(SAVE_FAILED)
  await expect.poll(() => Object.keys(server.row.filled_cells).length).toBe(2)
  await page.waitForTimeout(500)
  await expectNotFinished(page, server)
  server.release('get_session')
  await expectFinished(page, server)
  expect(server.row.filled_cells).toEqual(SOLVED)
})

test('the others are told of a Reveal only once a letter is saved', async ({ page }) => {
  const server = await open(page)
  const told = () => server.realtime.frames.filter((f) => f.includes('reveal')).length
  server.hold('reveal_cell')
  await cell(page, 1).click()
  await useMenu(page, 'חשיפה', 'מילה')
  await page.getByRole('button', { name: 'לחשוף', exact: true }).click()
  await expect.poll(() => calls(server, 'reveal_cell').length).toBeGreaterThan(0)
  // Nothing marks a broadcast that is not sent, so give a wrong one time to arrive.
  await page.waitForTimeout(500)
  expect(told()).toBe(0)
  server.release('reveal_cell')
  await expect.poll(told).toBe(1)
})

test('the game is not stamped as finished while the last letter is still on its way', async ({ page }) => {
  const server = await open(page, { row: ALMOST })
  server.hold('set_cell')
  await type(page, 3, 'ש')
  await expect(letters(page)).toHaveText(['ש', 'מ', 'ש'])
  await expect.poll(() => calls(server, 'set_cell').length).toBe(1)
  // Nothing marks a request that is not sent, so give a wrong one time to arrive.
  await page.waitForTimeout(500)
  await expectNotFinished(page, server)
  server.release('set_cell')
  await expectFinished(page, server)
})

test('a failed completion stamp warns, and is retried without a reload', async ({ page }) => {
  const server = await open(page, { row: ALMOST })
  server.fail('mark_completed', { times: Infinity })
  await type(page, 3, 'ש')
  await expect(dialog(page)).toBeVisible()
  await expect(alert(page)).toContainText(RETRYING)
  expect(server.row.completed_at).toBeNull()
  server.fail('mark_completed', { times: 0 })
  await expect.poll(() => server.row.completed_at, { timeout: 15_000 }).not.toBeNull()
  await expect(alert(page)).toHaveCount(0)
  await expect(dialog(page)).toBeVisible()
})

test('retrying the completion stamp leaves focus where the player put it in the solved dialog', async ({ page }) => {
  const server = await open(page, { row: ALMOST })
  server.fail('mark_completed', { times: Infinity })
  await type(page, 3, 'ש')
  await expect(dialog(page).getByRole('button').first()).toBeFocused()
  await page.keyboard.press('Tab')
  const playAgain = dialog(page).getByRole('button').nth(1)
  await expect(playAgain).toBeFocused()
  const before = calls(server, 'mark_completed').length
  await expect.poll(() => calls(server, 'mark_completed').length, { timeout: 15_000 }).toBeGreaterThan(before + 1)
  await expect(playAgain).toBeFocused()
})

test("a friend's letter in a cell that failed to save is kept, and the player is told", async ({ page }) => {
  const server = await open(page)
  // Only the first write fails: sending ours again would succeed, and overwrite the friend's.
  server.fail('set_cell')
  server.hold('get_session')
  await type(page, 1, 'ש')
  await expect(alert(page)).toContainText(RETRYING)
  server.friend({ rpc: 'set_cell', args: { p_key: '0,1', p_letter: 'ת' } })
  server.release('get_session')
  await expect(alert(page)).toContainText(OVERWRITTEN)
  await expect(alert(page)).not.toContainText(RETRYING)
  await expect(letters(page)).toHaveText(['ת'])
  expect(sent(server, 'set_cell')).toEqual(['ש'])
  expect(server.row.filled_cells).toEqual({ '0,1': 'ת' })
  await expect(alert(page)).toContainText('האות ש, שורה 1, עמודה 2')

  await cell(page, 3).click()
  await expect(cell(page, 3)).toHaveAttribute('aria-selected', 'true')
  await alert(page).getByRole('button', { name: 'מעבר למשבצת' }).click()
  await expect(cell(page, 1)).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('.sv-input')).toBeFocused()

  await dismiss(page).click()
  await expect(alert(page)).toHaveCount(0)
  // Closing the notice with the pointer leaves the keyboard in the grid.
  await expect(page.locator('.sv-input')).toBeFocused()
})

test('a write whose response was lost is not sent again', async ({ page }) => {
  const server = await open(page)
  server.fail('set_cell', { status: 0, applied: true })
  await type(page, 1, 'ש')
  await expect(alert(page)).toContainText(RETRYING)
  await expect(alert(page)).toHaveCount(0)
  await expect(letters(page)).toHaveText(['ש'])
  expect(sent(server, 'set_cell')).toEqual(['ש'])
})

test('a rejected write is rolled back, not retried, and the player is told', async ({ page }) => {
  const server = await open(page)
  server.fail('set_cell', { status: 400 })
  await type(page, 1, 'ש')
  await expect(alert(page)).toContainText(REJECTED)
  await expect(letters(page)).toHaveCount(0)
  // Longer than the first retry's wait.
  await page.waitForTimeout(1500)
  expect(sent(server, 'set_cell')).toEqual(['ש'])
  await expect(alert(page)).not.toContainText(RETRYING)
})

// Fails the first write and every read after it, until three retry rounds are behind: the next is 8 s away, so
// a save much sooner than that was asked for by something else.
async function failThreeRounds(page, server) {
  const reads = () => calls(server, 'get_session').length - before
  server.fail('set_cell')
  server.fail('get_session', { times: Infinity })
  const before = calls(server, 'get_session').length
  await type(page, 1, 'ש')
  // The clock skips the waits between rounds, a step at a time so each round's reply can arrive.
  await expect(async () => {
    if (reads() < 3) await page.clock.runFor(500)
    expect(reads()).toBe(3)
  }).toPass({ intervals: [50] })
}

test('coming back online retries at once', async ({ page }) => {
  await page.clock.install()
  const server = await open(page)
  await failThreeRounds(page, server)
  server.fail('get_session', { times: 0 })
  await comeOnline(page)
  await expect.poll(() => server.row.filled_cells, { timeout: 3000 }).toEqual({ '0,1': 'ש' })
})

test('a realtime rejoin retries at once', async ({ page }) => {
  await page.clock.install()
  const server = await open(page)
  await failThreeRounds(page, server)
  server.drop()
  await expect.poll(() => !!server.realtime.join, { timeout: 5000 }).toBe(true)
  expect(server.row.filled_cells).toEqual({})
  server.fail('get_session', { times: 0 })
  server.realtime.join()
  await expect.poll(() => server.row.filled_cells, { timeout: 2000 }).toEqual({ '0,1': 'ש' })
})

test('a cell has one request out at a time, and the latest letter is the one saved', async ({ page }) => {
  const server = await open(page)
  server.hold('set_cell', { times: 1 })
  await type(page, 1, 'ש')
  await type(page, 1, 'ת')
  await expect(letters(page)).toHaveText(['ת'])
  await page.waitForTimeout(500)
  expect(sent(server, 'set_cell')).toEqual(['ש'])
  server.release('set_cell')
  await expect.poll(() => server.row.filled_cells).toEqual({ '0,1': 'ת' })
  expect(sent(server, 'set_cell')).toEqual(['ש', 'ת'])
  await expect(letters(page)).toHaveText(['ת'])
})

test('a request that never answers is given up after the time limit and retried', async ({ page }) => {
  await page.clock.install()
  const server = await open(page)
  server.hold('set_cell', { times: 1 })
  await type(page, 1, 'ש')
  await expect.poll(() => sent(server, 'set_cell')).toEqual(['ש'])
  await page.clock.runFor(10_000)
  await expect(alert(page)).toContainText(RETRYING)
  await page.clock.runFor(1000)
  await expect.poll(() => server.row.filled_cells).toEqual({ '0,1': 'ש' })
  await expect(alert(page)).toHaveCount(0)
})

test('an erase and a pencil letter made offline are applied in that order after reconnecting', async ({ page }) => {
  const server = await open(page, { row: { filled_cells: { '0,1': 'ש' } } })
  const rpcs = ['set_cell', 'set_pencil_cell', 'get_session']
  for (const rpc of rpcs) server.fail(rpc, { status: 0, times: Infinity })
  await cell(page, 1).click()
  await page.keyboard.press('Backspace')
  await expect(alert(page)).toContainText(RETRYING)
  await togglePencil(page)
  await type(page, 1, 'ב')
  await expect(letters(page)).toHaveCount(0)
  await expect(page.locator('.sv-pencil')).toHaveText(['ב'])

  const offline = server.calls.length
  for (const rpc of rpcs) server.fail(rpc, { times: 0 })
  await comeOnline(page)
  await expect.poll(() => server.row.pencil_cells).toEqual({ '0,1': 'ב' })
  expect(server.row.filled_cells).toEqual({})
  const writes = server.calls.slice(offline).filter((c) => c.rpc !== 'get_session')
  expect(writes.map((c) => c.rpc)).toEqual(['set_cell', 'set_pencil_cell'])
  await expect(alert(page)).toHaveCount(0)
})

test('when a friend finishes the game, letters still unsaved are dropped and the player is told', async ({ page }) => {
  const server = await open(page)
  server.fail('set_cell', { times: Infinity })
  await type(page, 1, 'ש')
  await expect(alert(page)).toContainText(RETRYING)
  server.friend({ rpc: 'mark_completed', args: {} })
  await expect(alert(page)).toContainText(FINISHED)
  await expect(alert(page)).not.toContainText(RETRYING)
  await expect(letters(page)).toHaveCount(0)
  await expect(dialog(page)).toBeVisible()
})

test('no solved dialog while another change is unsaved, even once the last letter is saved', async ({ page }) => {
  const server = await open(page, { row: ALMOST })
  server.hold('set_cell', { times: 1 })
  await type(page, 3, 'ש')
  await expect.poll(() => calls(server, 'set_cell').length).toBe(1)
  server.fail('set_cell', { times: Infinity })
  await type(page, 1, 'ש')
  await expect(alert(page)).toContainText(RETRYING)
  // No retry round can succeed, so the second change stays unsaved while the held one lands.
  server.fail('get_session', { times: Infinity })
  server.fail('set_cell', { times: 0 })
  server.release('set_cell')
  await expect.poll(() => server.row.filled_cells).toEqual(SOLVED)
  await page.waitForTimeout(500)
  await expectNotFinished(page, server)
  server.fail('get_session', { times: 0 })
  await expectFinished(page, server, { timeout: 15_000 })
})

test('a Check that could not be shared says so until the notice is closed', async ({ page }) => {
  await page.clock.install()
  const server = await open(page, { row: { filled_cells: { '0,1': 'ת' } } })
  server.fail('set_checked_cells')
  await cell(page, 1).click()
  await useMenu(page, 'בדיקה', 'משבצת')
  await expect(alert(page)).toContainText(CHECK_FAILED)
  // A later write that succeeds does not take the notice away. From the keyboard: a tap this soon after the
  // menu's, where the grid is under it, counts as the second half of a double-click.
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.type('מ')
  await expect.poll(() => server.row.filled_cells).toEqual({ '0,1': 'ת', '0,2': 'מ' })
  await expect(alert(page)).toContainText(CHECK_FAILED)
  await dismiss(page).click()
  await expect(alert(page)).toHaveCount(0)
})

test('closing a notice with the keyboard puts focus back in the grid', async ({ page }) => {
  const server = await open(page)
  server.fail('set_cell', { status: 400 })
  await type(page, 1, 'ש')
  await expect(alert(page)).toContainText(REJECTED)
  await dismiss(page).press('Enter')
  await expect(alert(page)).toHaveCount(0)
  await expect(page.locator('.sv-input')).toBeFocused()
})

const wrong = (page) => page.locator('.is-wrong')
const right = (page) => page.locator('.is-right')
const checkedKeys = (server) => Object.keys(server.row.checked_cells)

test('a Check mark that could not be shared is taken back, and the notice stays', async ({ page }) => {
  const server = await open(page, { row: { filled_cells: { '0,1': 'ת' } } })
  server.fail('set_checked_cells')
  await cell(page, 1).click()
  await useMenu(page, 'בדיקה', 'משבצת')
  await expect(alert(page)).toContainText(CHECK_FAILED)
  await expect(wrong(page)).toHaveCount(0)
  // The mark may have landed with its reply lost: a clear went out, and the row has none.
  await expect.poll(() => calls(server, 'set_checked_cells').length).toBeGreaterThan(1)
  expect(checkedKeys(server)).toEqual([])
})

test('a wrong mark stays until the letter changes, also after the player leaves', async ({ page }) => {
  await page.clock.install()
  const server = await open(page, { row: { filled_cells: { '0,1': 'ת' } } })
  await cell(page, 1).click()
  await useMenu(page, 'בדיקה', 'משבצת')
  await expect.poll(() => checkedKeys(server)).toEqual(['0,1'])
  await page.clock.runFor(60_000)
  await expect(wrong(page)).toHaveCount(1)
  await type(page, 1, 'ש')
  await expect(wrong(page)).toHaveCount(0)
  await type(page, 2, 'ת')
  await cell(page, 2).click()
  await useMenu(page, 'בדיקה', 'משבצת')
  await expect.poll(() => checkedKeys(server)).toEqual(['0,2'])
  await leave(page)
  await page.clock.runFor(10_000)
  expect(checkedKeys(server)).toEqual(['0,2'])
})

test('a stored mark that sits on a right letter or an empty cell is not shown', async ({ page }) => {
  await open(page, {
    row: { filled_cells: { '0,1': 'ש', '0,2': 'ת' }, checked_cells: { '0,1': true, '0,2': true, '0,3': true } },
  })
  await expect(wrong(page)).toHaveCount(1)
  await expect(wrong(page)).toHaveText('ת')
})

test('Check leaves out a letter that failed to save: no mark, no flash, not broadcast', async ({ page }) => {
  const server = await open(page, { row: { filled_cells: { '0,1': 'ש' } } })
  server.fail('set_cell', { times: Infinity })
  await type(page, 2, 'ת')
  await type(page, 3, 'ש')
  await expect(alert(page)).toContainText(RETRYING)
  await cell(page, 1).click()
  await useMenu(page, 'בדיקה', 'מילה')
  await expect(right(page)).toHaveCount(1)
  await expect(wrong(page)).toHaveCount(0)
  await expect(page.getByText('נכונות: 1, שגויות: 0, לא נבדקו כי לא נשמרו: 2')).toBeAttached()
  await expect.poll(() => calls(server, 'set_checked_cells').length).toBe(1)
  expect(calls(server, 'set_checked_cells')[0].args.p_scope).toEqual(['0,1'])
  await expect.poll(() => server.realtime.frames.length).toBe(1)
  expect(server.realtime.frames[0]).toContain('0,1')
  expect(server.realtime.frames[0]).not.toContain('0,3')
})

test('a mark waits for the letter it judges and then lands', async ({ page }) => {
  const server = await open(page)
  server.hold('set_cell')
  await type(page, 2, 'ת')
  await expect.poll(() => calls(server, 'set_cell').length).toBe(1)
  await cell(page, 2).click()
  await useMenu(page, 'בדיקה', 'משבצת')
  // A later letter is sent as soon as it is typed, so once it is out the writer has had its turn with the mark.
  await type(page, 3, 'ש')
  await expect.poll(() => calls(server, 'set_cell').length).toBe(2)
  expect(calls(server, 'set_checked_cells')).toEqual([])
  server.release('set_cell')
  await expect.poll(() => checkedKeys(server)).toEqual(['0,2'])
})

test('Check does not flash a correct letter that is still being saved', async ({ page }) => {
  const server = await open(page, { row: { filled_cells: { '0,1': 'ש' } } })
  server.hold('set_cell')
  await type(page, 2, 'מ')
  await expect.poll(() => calls(server, 'set_cell').length).toBe(1)
  await cell(page, 1).click()
  await useMenu(page, 'בדיקה', 'מילה')
  await expect.poll(() => server.realtime.frames.length).toBe(1)
  expect(server.realtime.frames[0]).toContain('0,1')
  expect(server.realtime.frames[0]).not.toContain('0,2')
  await expect(right(page)).toHaveCount(1)
})

test("an old mark in a friend's broadcast does not land on a new unsaved letter", async ({ page }) => {
  const server = await open(page, { row: { filled_cells: { '0,2': 'ת' }, checked_cells: { '0,2': true } } })
  server.fail('set_cell', { times: Infinity })
  await type(page, 2, 'מ')
  await expect(alert(page)).toContainText(RETRYING)
  server.friend({ rpc: 'set_cell', args: { p_key: '0,3', p_letter: 'ג' } })
  await expect(letters(page).filter({ hasText: 'ג' })).toBeVisible()
  await expect(wrong(page)).toHaveCount(0)
})

const pending = (page) => page.locator('.is-pending')
const status = (page) => page.locator('p[role="status"].lp-sr') // SyncNotice's; the page has other status lines

test('a cell whose letter failed to save is marked and read as not saved, and the player hears when all is saved', async ({
  page,
}) => {
  const server = await open(page, { row: { filled_cells: { '0,1': 'ש' } } })
  server.fail('set_cell', { times: Infinity })
  await type(page, 2, 'מ')
  await expect(alert(page)).toContainText(RETRYING)
  await expect(pending(page)).toHaveCount(1)
  await expect(pending(page)).toHaveAttribute('aria-label', /מ, טרם נשמר/)
  await cell(page, 1).click()
  await page.keyboard.press('Backspace')
  await expect(pending(page)).toHaveCount(2)
  await expect(pending(page).nth(0)).toHaveAttribute('aria-label', /טרם נשמר/)
  await expect(status(page).filter({ hasText: 'כל השינויים נשמרו' })).toHaveCount(0)
  server.fail('set_cell', { times: 0 })
  await expect(pending(page)).toHaveCount(0)
  await expect(alert(page)).toHaveCount(0)
  await expect(status(page).filter({ hasText: 'כל השינויים נשמרו' })).toHaveCount(1)
})

test('the "all saved" announcement is not made while a notice about a lost change is up', async ({ page }) => {
  const server = await open(page)
  server.fail('set_cell')
  server.hold('get_session')
  await type(page, 1, 'ש')
  await expect(alert(page)).toContainText(RETRYING)
  server.friend({ rpc: 'set_cell', args: { p_key: '0,1', p_letter: 'ת' } })
  server.release('get_session')
  // The warning is gone but the notice stays: saying everything is saved would be untrue.
  await expect(alert(page)).toContainText(OVERWRITTEN)
  await expect(alert(page)).not.toContainText(RETRYING)
  await expect(status(page)).toHaveText('')
  await dismiss(page).click()
  await expect(alert(page)).toHaveCount(0)
})

for (const lang of ['he', 'en']) {
  test(`axe and 320px: a pending cell and the warning (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await setLang(page, lang)
    const server = await open(page)
    server.fail('set_cell', { times: Infinity })
    await type(page, 1, 'ש')
    await expect(alert(page)).toBeVisible()
    await expect(pending(page)).toHaveCount(1)
    await expectAccessible(page)
  })
}

for (const lang of ['he', 'en']) {
  test(`axe and 320px: the notice naming a lost letter (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await setLang(page, lang)
    const server = await open(page)
    server.fail('set_cell')
    server.hold('get_session')
    await type(page, 1, 'ש')
    await expect(alert(page)).toBeVisible()
    server.friend({ rpc: 'set_cell', args: { p_key: '0,1', p_letter: 'ת' } })
    server.release('get_session')
    await expect(alert(page).getByRole('listitem')).toHaveCount(1)
    await expectAccessible(page)
  })
}

// Whether a tap in the middle of the element would reach it.
const tappable = (locator) =>
  locator.evaluate((el) => {
    const { left, top, width, height } = el.getBoundingClientRect()
    // eslint-disable-next-line no-undef -- the callback runs in the browser
    return el.contains(document.elementFromPoint(left + width / 2, top + height / 2))
  })
const gridTop = async (page) => (await page.locator('.sv-grid').boundingBox()).y

test('the save warning leaves the board where it is, and the squares under it take taps', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 })
  const server = await open(page, { size: { rows: 6, cols: 4 } })
  server.fail('set_cell', { times: Infinity })
  await cell(page, 1).click()
  const before = await gridTop(page)
  await page.keyboard.type('א')
  await expect(alert(page)).toContainText(RETRYING)
  expect(await gridTop(page)).toBe(before)
  // The warning is over the grid, but not over the square being typed in.
  const cursor = page.locator('.sv-grid .is-cursor')
  await expect.poll(() => tappable(cursor)).toBe(true)
  const box = await alert(page).boundingBox()
  const at = await cursor.boundingBox()
  expect(box.y).toBeGreaterThanOrEqual(at.y + at.height)
  // A tap in the middle of the warning selects the square under it.
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect.poll(async () => (await cursor.boundingBox()).y).toBeGreaterThan(at.y)
  await expect.poll(() => tappable(cursor)).toBe(true)
})

for (const lang of ['he', 'en']) {
  test(`a short 320px screen: the notice can be used and leaves the target square in sight (${lang})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 480 })
    await setLang(page, lang)
    const server = await open(page, { size: { rows: 6, cols: 4 } })
    server.fail('set_cell')
    server.hold('get_session')
    await type(page, 1, 'א')
    await expect(alert(page)).toBeVisible()
    server.friend({ rpc: 'set_cell', args: { p_key: '0,1', p_letter: 'ת' } })
    server.release('get_session')
    await cell(page, 21).click()
    await alert(page).getByRole('listitem').getByRole('button').click()
    const cursor = page.locator('.sv-grid .is-cursor')
    await expect(cursor).toContainText('ת')
    await expect.poll(() => tappable(cursor)).toBe(true)
    await alert(page).locator('.sv-notice button').click()
    await expect(alert(page)).toHaveCount(0)
  })
}

test('with no room under a low cursor square, the warning stays on screen and off the square', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 360 })
  const server = await open(page, { size: { rows: 6, cols: 4 } })
  server.fail('set_cell', { times: Infinity })
  await type(page, 21, 'א')
  const cursor = page.locator('.sv-grid .is-cursor')
  await expect(alert(page)).toBeVisible()
  // The square sits at the bottom of the window.
  await cursor.evaluate((el) => el.scrollIntoView({ block: 'end' }))
  await expect
    .poll(async () => {
      const box = await alert(page).boundingBox()
      const at = await cursor.boundingBox()
      return box.y + box.height <= 360 && (box.y + box.height <= at.y || box.y >= at.y + at.height)
    })
    .toBe(true)
})

// Opens a session whose writes all fail, with one letter typed and the failure shown.
const openFailing = async (page) => {
  const server = await open(page)
  server.fail('set_cell', { times: Infinity })
  await type(page, 1, 'ש')
  await expect(alert(page)).toContainText(SAVE_FAILED)
  return server
}
// The background retry gets up to 15 s to land the letter.
const savedLetter = (server) => expect.poll(() => server.row.filled_cells, { timeout: 15_000 }).toEqual({ '0,1': 'ש' })

// Leaving the session and coming back inside the app, without a reload.
/* eslint-disable no-undef -- the callback runs in the browser */
const leave = (page) =>
  page.evaluate(() => {
    window.history.pushState({}, '', '/privacy')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
/* eslint-enable no-undef */
const comeBack = async (page) => {
  await page.goBack()
  await expect(page.locator('.sv-grid')).toBeVisible()
}

test('closing the tab with a letter that failed to save asks first, and dismissing keeps the letter', async ({
  page,
}) => {
  await openFailing(page)
  const types = []
  page.on('dialog', (d) => {
    types.push(d.type())
    return d.dismiss()
  })
  await page.close({ runBeforeUnload: true })
  await expect.poll(() => types, { timeout: 3000 }).toEqual(['beforeunload'])
  expect(page.isClosed()).toBe(false)
  await expect(letters(page)).toHaveText(['ש'])
  await expect(alert(page)).toContainText(SAVE_FAILED)
})

test('closing the tab with nothing unsaved does not ask', async ({ page }) => {
  const server = await open(page)
  await type(page, 1, 'ש')
  await expect.poll(() => server.row.filled_cells).toEqual({ '0,1': 'ש' })
  await expect(alert(page)).toHaveCount(0)
  let asked = false
  page.on('dialog', (d) => {
    asked = true
    return d.dismiss()
  })
  await page.close({ runBeforeUnload: true })
  await expect.poll(() => page.isClosed()).toBe(true)
  expect(asked).toBe(false)
})

test('a letter pending when the player leaves is saved while away, and nothing is pending on return', async ({
  page,
}) => {
  const server = await open(page)
  server.fail('set_cell')
  await type(page, 1, 'ש')
  await expect(alert(page)).toContainText(RETRYING)
  await leave(page)
  await expect(page.locator('.sv-grid')).toHaveCount(0)
  await savedLetter(server)
  await comeBack(page)
  await expect(letters(page)).toHaveText(['ש'])
  await expect(pending(page)).toHaveCount(0)
  await expect(alert(page)).toHaveCount(0)
})

test('back in the session while writes keep failing, the letter is shown, marked, and warned about', async ({
  page,
}) => {
  const server = await openFailing(page)
  await leave(page)
  await expect(page.locator('.sv-grid')).toHaveCount(0)
  await comeBack(page)
  await expect(letters(page)).toHaveText(['ש'])
  await expect(pending(page)).toHaveCount(1)
  await expect(alert(page)).toContainText(SAVE_FAILED)
  server.fail('set_cell', { times: 0 })
  await savedLetter(server)
  await expect(alert(page)).toHaveCount(0)
})

// The Supabase requests not answered yet. Call before the page makes any.
function trackRequests(page) {
  const inFlight = new Set()
  page.on('request', (r) => r.url().includes('.supabase.co/') && inFlight.add(r))
  page.on('requestfinished', (r) => inFlight.delete(r))
  page.on('requestfailed', (r) => inFlight.delete(r))
  return inFlight
}

// Runs the page's clock on a second at a time, waiting after each for the requests to be answered. In one jump,
// the app's 10 s limit on a request can pass before the stub's reply, which takes real time, arrives.
async function runClock(page, inFlight, ms) {
  for (let ran = 0; ran < ms; ran += 1000) {
    await page.clock.runFor(1000)
    await expect.poll(() => inFlight.size).toBe(0)
  }
}

test('a letter erased after coming back is not written back by the writer left behind', async ({ page }) => {
  await page.clock.install()
  const inFlight = trackRequests(page)
  const server = await openFailing(page)
  await leave(page)
  await comeBack(page)
  await type(page, 1, 'מ')
  await page.keyboard.press('Backspace')
  server.fail('set_cell', { times: 0 })
  // Past the longest wait between retries, and again: a second writer would still hold the old letter.
  await runClock(page, inFlight, 35_000)
  await expect(pending(page)).toHaveCount(0)
  await runClock(page, inFlight, 35_000)
  expect(server.row.filled_cells).toEqual({})
  await expect(letters(page)).toHaveCount(0)
})

test('a tab that becomes visible again retries at once', async ({ page }) => {
  const server = await openFailing(page)
  const before = calls(server, 'set_cell').length
  // eslint-disable-next-line no-undef -- the callback runs in the browser
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  // Sooner than the first 1 s backoff.
  await expect.poll(() => calls(server, 'set_cell').length, { timeout: 700 }).toBeGreaterThan(before)
})

test('coming online after leaving still retries at once', async ({ page }) => {
  const server = await openFailing(page)
  await leave(page)
  const before = calls(server, 'set_cell').length
  await comeOnline(page)
  await expect.poll(() => calls(server, 'set_cell').length, { timeout: 700 }).toBeGreaterThan(before)
})

test('retrying a failed load on return keeps the letters that are still waiting', async ({ page }) => {
  const server = await open(page)
  server.fail('set_cell', { status: 0, times: Infinity })
  await type(page, 1, 'ש')
  await expect(alert(page)).toContainText(RETRYING)
  await page.getByRole('contentinfo').getByRole('link', { name: 'מדיניות פרטיות' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('מדיניות פרטיות')
  server.fail('get_session', { status: 0, times: Infinity })
  await page.goBack()
  const retry = page.getByRole('button', { name: 'נסו שוב' })
  await expect(retry).toBeVisible()
  // Gone if the page reloads, and the queued letter with it.
  await page.evaluate('window.sameDocument = true')
  server.fail('get_session', { times: 0 })
  server.fail('set_cell', { times: 0 })
  await retry.click()
  await expect(letters(page)).toHaveText('ש')
  expect(await page.evaluate('window.sameDocument')).toBe(true)
  await comeOnline(page)
  await expect.poll(() => server.row.filled_cells).toEqual({ '0,1': 'ש' })
})

// Supabase calls are aborted rather than the whole browser going offline, which would stop the reload too.
test('a letter not yet saved survives a reload, and is saved afterwards', async ({ page }) => {
  const server = await open(page)
  server.fail('set_cell', { times: Infinity })
  await type(page, 1, 'ש')
  await expect(alert(page)).toContainText(RETRYING)
  page.on('dialog', (prompt) => prompt.accept())
  await page.reload()
  await expect(letters(page)).toHaveText(['ש'])
  server.fail('set_cell', { times: 0 })
  server.realtime.join()
  await comeOnline(page)
  await expect.poll(() => server.row.filled_cells).toEqual({ '0,1': 'ש' })
  await expect(alert(page)).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage))).not.toContain(`solver:unsaved:${SID}`)
})
