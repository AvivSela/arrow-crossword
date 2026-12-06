import { test, expect } from '@playwright/test'
import { CORS } from './helpers/auth.js'
import { SID, stubSolver } from './helpers/solver.js'

// Counts the `set_cell` replies the app has dealt with, as `window.handledWrites`: one is counted once the app
// has read its body, its promise chain has run (the timeout) and the result has been rendered (two frames).
/* eslint-disable no-undef -- the callbacks run in the browser */
const countHandledWrites = (page) =>
  page.addInitScript(() => {
    const send = window.fetch
    window.handledWrites = 0
    const count = () => window.handledWrites++
    window.fetch = async (input, init) => {
      const response = await send(input, init)
      if (!String(input.url ?? input).endsWith('/rpc/set_cell')) return response
      const read = response.text.bind(response)
      response.text = async () => {
        const body = await read()
        setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(count)))
        return body
      }
      return response
    }
  })
const bothHandled = (page) => page.waitForFunction(() => window.handledWrites >= 2)
/* eslint-enable no-undef */

test('a letter that failed to save is still reported, or gets saved, after a later write succeeds', async ({
  page,
}) => {
  await stubSolver(page)
  await countHandledWrites(page)
  const writes = []
  // Registered after stubSolver, so it takes priority: only the first set_cell fails.
  await page.route('**/rest/v1/rpc/set_cell', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const { p_key, p_letter } = route.request().postDataJSON()
    const status = writes.length === 0 ? 500 : 200
    writes.push({ p_key, p_letter, status })
    return route.fulfill({
      status,
      headers: { ...CORS, 'content-type': 'application/json' },
      body: JSON.stringify(status === 200 ? null : { code: 'P0001', message: 'boom' }),
    })
  })
  await page.goto(`/b/b1/s/${SID}`)
  await page.locator('.sv-grid > div').nth(1).click()

  await page.keyboard.type('ש')
  const warning = page.getByRole('alert')
  await expect(warning).toContainText('לא הצלחנו לשמור')

  await page.keyboard.type('מ')
  // Nothing on screen has to change when the app handles the second reply, so wait for the page to report it.
  await bothHandled(page)

  const first = writes[0]
  const saved = () => writes.some((w) => w.status === 200 && w.p_key === first.p_key && w.p_letter === first.p_letter)
  await expect
    .poll(async () => saved() || (await warning.isVisible()), {
      message: `the first letter (${first.p_key}) was neither saved nor still reported; writes: ${JSON.stringify(writes)}`,
    })
    .toBe(true)
})
