import { SUPABASE_URL } from '../env.js'

export const TEST_USER = { id: 'test-user-1', email: 'test@example.com' }

const storageKey = `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`

// Writes a session supabase-js accepts as-is; the far-future expiry avoids a token refresh call.
export async function fakeSignIn(page, { anonymous = false } = {}) {
  const session = {
    access_token: 'fake',
    refresh_token: 'fake',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 10 * 365 * 86400,
    user: { ...TEST_USER, is_anonymous: anonymous, aud: 'authenticated', role: 'authenticated' },
  }
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [storageKey, JSON.stringify(session)])
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}

// Stubs the boards table (list/insert/remove/patch) and clue_bank (clues: { GET, POST, PATCH }). Handlers get the Playwright request and return { status, body }.
// Returns the list of intercepted requests so tests can assert on them.
export async function stubSupabase(page, { list, insert, remove, patch, clues = {} } = {}) {
  const seen = []
  // Registered first, so the specific routes below take priority.
  await page.route('**/*.supabase.co/**', (route) => route.abort())
  await page.route('**/auth/v1/logout*', (route) => route.fulfill({ status: 204, headers: CORS }))
  await page.route('**/rest/v1/boards*', async (route) => {
    const req = route.request()
    const method = req.method()
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    seen.push({ method, url: req.url(), body: req.postData() ? JSON.parse(req.postData()) : null })
    const handler = { GET: list, POST: insert, DELETE: remove, PATCH: patch }[method]
    const { status = 200, body = [] } = handler ? handler(req) : { status: 404, body: { message: 'unstubbed' } }
    await route.fulfill({
      status,
      headers: { ...CORS, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  })
  await page.route('**/rest/v1/clue_bank*', async (route) => {
    const req = route.request()
    const method = req.method()
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    seen.push({ method, url: req.url(), body: req.postData() ? JSON.parse(req.postData()) : null, table: 'clue_bank' })
    const handler = clues[method]
    const { status = 200, body = [] } = handler ? handler(req) : { status: 404, body: { message: 'unstubbed' } }
    await route.fulfill({
      status,
      headers: { ...CORS, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  })
  return seen
}
