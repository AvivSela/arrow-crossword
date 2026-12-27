import { SUPABASE_URL } from '../env.js'

export const TEST_USER = { id: 'test-user-1', email: 'test@example.com' }
// What Google also puts in a session; the public pages must show none of it.
export const TEST_PROFILE = { full_name: 'Testy McSecret', avatar_url: 'https://avatars.example.com/secret-face.png' }

export const storageKey = `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`

export const fakeSession = ({ anonymous = false, expired = false, id = TEST_USER.id } = {}) => ({
  access_token: 'fake',
  refresh_token: 'fake',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + (expired ? -3600 : 10 * 365 * 86400),
  user: {
    ...TEST_USER,
    id,
    user_metadata: TEST_PROFILE,
    is_anonymous: anonymous,
    aud: 'authenticated',
    role: 'authenticated',
  },
})

// Writes a session supabase-js accepts as-is; the far-future expiry avoids a token refresh call.
// With `expired`, supabase-js calls auth/v1/token before getSession resolves.
export async function fakeSignIn(page, options) {
  const session = fakeSession(options)
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [storageKey, JSON.stringify(session)])
}

export const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
}

// `page.route` does not see WebSockets: without this the app dials the real realtime host. This one opens and never
// answers; `stubRealtime`, registered later, takes over.
export const muteRealtime = (page) => page.routeWebSocket(/realtime/, () => {})

// The rows a `.range()` read asks for: without this a paged read of a stubbed table never reaches an empty page.
function ranged(url, rows) {
  const params = new URL(url).searchParams
  const from = Number(params.get('offset') ?? 0)
  const limit = params.get('limit')
  return Array.isArray(rows) ? rows.slice(from, limit === null ? undefined : from + Number(limit)) : rows
}

// Stubs the boards table (list/insert/remove/patch), clue_bank (clues: { GET, POST, PATCH }) and board_likes
// (likes: { GET, POST, DELETE }). Handlers get the Playwright request and return (or resolve to) { status, body };
// an async handler can hold a reply back.
// Returns the list of intercepted requests so tests can assert on them; all but the boards ones carry `table`.
export async function stubSupabase(page, { list, insert, remove, patch, clues = {}, likes = {} } = {}) {
  const seen = []
  // Registered first, so the specific routes below take priority.
  await page.route('**/*.supabase.co/**', (route) => route.abort())
  await muteRealtime(page)
  await page.route('**/auth/v1/logout*', (route) => route.fulfill({ status: 204, headers: CORS }))
  const stubTable = (name, handlers) =>
    page.route(`**/rest/v1/${name}*`, async (route) => {
      const req = route.request()
      const method = req.method()
      if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
      seen.push({
        method,
        url: req.url(),
        body: req.postData() ? JSON.parse(req.postData()) : null,
        ...(name !== 'boards' && { table: name }),
      })
      const handler = handlers[method]
      const { status = 200, body = [] } = handler ? await handler(req) : { status: 404, body: { message: 'unstubbed' } }
      await route.fulfill({
        status,
        headers: { ...CORS, 'content-type': 'application/json' },
        body: JSON.stringify(name === 'clue_bank' && method === 'GET' ? ranged(req.url(), body) : body),
      })
    })
  await stubTable('boards', { GET: list, POST: insert, DELETE: remove, PATCH: patch })
  await stubTable('clue_bank', clues)
  await stubTable('board_likes', likes)
  return seen
}

// A handler whose reply is held back until release(); `asked` resolves when the first request arrives.
export function gate(reply) {
  let release, arrived
  const released = new Promise((resolve) => (release = resolve))
  const asked = new Promise((resolve) => (arrived = resolve))
  const handler = async (req) => {
    arrived()
    await released
    return reply(req)
  }
  return { handler, release, asked }
}

// What supabase-js does in this tab when another one signs in: the new session is in storage and is broadcast on a
// channel named after the storage key. There is no signed-out state in between.
export const signInElsewhere = (page, session) =>
  page.evaluate(
    ([key, value]) => {
      localStorage.setItem(key, JSON.stringify(value))
      new BroadcastChannel(key).postMessage({ event: 'SIGNED_IN', session: value })
    },
    [storageKey, session]
  )

// Clicks the button and returns the URL of the authorize request it makes.
export async function authorizeUrl(page, button) {
  await page.route('**/auth/v1/authorize*', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Google</title>' })
  )
  const request = page.waitForRequest('**/auth/v1/authorize*')
  await button.click()
  return new URL((await request).url())
}

// Whether leaving the page now would ask first.
export const leaveIsGuarded = (page) =>
  page.evaluate(() => {
    const event = new Event('beforeunload', { cancelable: true })
    // eslint-disable-next-line no-undef -- runs in the browser
    window.dispatchEvent(event)
    return event.defaultPrevented
  })
