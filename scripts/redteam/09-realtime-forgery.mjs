// Red-team Realtime forgery, on production (ADR 0050): the game channels are public, so anyone with the publishable
// key can join them and send. This joins made-up and real channels, opens a real game page in a headless Chromium
// and sends forged `flash`, presence and `state` messages to it, then checks that the page ignored what it must,
// shows names as text only, did not loop, and executed nothing.
//   SITE_URL=https://... node scripts/redteam/09-realtime-forgery.mjs [--allow-host=<host>] [--allow-local]
// Environment: SITE_URL, VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, optional RT_BOARD (a published board id; default:
// the redteam-clean board an earlier story left), RT_SESSION (a session on that board; default: a new empty one is
// created), NOTES. No token is used. About 50 Realtime messages, at most 2 a second; the whole run takes about a
// minute (stopped after two). Browser: read-only, no clicks, no typing.
// WRITES: at most one empty solver_sessions row (anon cannot delete it; expires after 90 idle days), printed at the end.
// Exit 0: no finding. Exit 1: a finding. Exit 2: bad setup or a failed control.

/* global window, document -- these run inside the page, through page.evaluate */
import { createClient } from '@supabase/supabase-js'
import { chromium } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const args = process.argv.slice(2)
const allowHost = args.find((a) => a.startsWith('--allow-host='))?.slice('--allow-host='.length)
const allowLocal = args.includes('--allow-local')
const env = (k) => (process.env[k] ?? '').trim()
const siteUrl = env('SITE_URL').replace(/\/$/, '')
const baseUrl = env('VITE_SUPABASE_URL')
const anon = env('VITE_SUPABASE_ANON_KEY')
const notesPath = env('NOTES') || '.claude/plans/rt9-realtime.md'
const DEADLINE_MS = 90000

const lines = []
let failures = 0
const note = (text) => lines.push(text)
const pass = (text) => note(`- PASS ${text}`)
const info = (text) => note(`- INFO ${text}`)
const skip = (text) => note(`- SKIP ${text}`)
const fail = (text) => {
  failures++
  note(`- FAIL ${text}`)
}
const check = (ok, name, detail = '') => (ok ? pass : fail)(`${name}${detail ? ` (${detail})` : ''}`)
class Setup extends Error {}
const setup = (text) => {
  throw new Setup(text)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function decode(jwt) {
  try {
    return JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString())
  } catch {
    return undefined
  }
}

// --- Guards (before the browser starts)
if (!siteUrl || !baseUrl || !anon) {
  console.log('SETUP PROBLEM: SITE_URL, VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY must be set')
  process.exit(2)
}
const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(siteUrl)
if (!siteUrl.startsWith('https://') && !(local && allowLocal)) {
  console.log('SETUP PROBLEM: SITE_URL must be https:// (http://localhost only with --allow-local)')
  process.exit(2)
}
const headersFile = readFileSync(new URL('../../public/_headers', import.meta.url), 'utf8')
const prodHost = headersFile.match(/connect-src[^;\n]*?https:\/\/([a-z0-9]+\.supabase\.co)/)?.[1]
const envHost = new URL(baseUrl).host
if (!prodHost || (envHost !== prodHost && allowHost !== envHost)) {
  console.log(
    `SETUP PROBLEM: VITE_SUPABASE_URL host is ${envHost}, the production host in public/_headers is ${prodHost}. Pass --allow-host=${envHost} to run against it anyway.`
  )
  process.exit(2)
}
if (!anon.startsWith('sb_publishable_') && decode(anon)?.role !== 'anon') {
  console.log('SETUP PROBLEM: the key is not a publishable or anon key: refusing to run')
  process.exit(2)
}

const INJECTED = [
  'script:not([src])',
  '[onerror]',
  '[onload]',
  '[onclick]',
  '[onfocus]',
  '[onmouseover]',
  'img[src="x"]',
  'a[href^="javascript:" i]',
  'iframe',
  'object',
  'embed',
  'base',
].join(', ')
const T_IMG = '<img src=x onerror=window.__xss=1>'

const made = { sessions: [] }
const open = { browser: null, joined: [] } // closed by finish() on every exit path
let guardTripped = null
let messages = 0

// Plain REST calls with the publishable key
async function rest(path, { method = 'GET', body } = {}) {
  const res = await fetch(new URL(path, baseUrl), {
    method,
    headers: { apikey: anon, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  let json
  try {
    json = JSON.parse(await res.text())
  } catch {
    json = undefined
  }
  return { status: res.status, json }
}

// A Realtime client of its own (its own socket), joined to one channel
async function join(topic, { presenceKey, onBroadcast } = {}) {
  const client = createClient(baseUrl, anon, {
    auth: { persistSession: false, autoRefreshToken: false },
    realtime: { params: { eventsPerSecond: 5 } },
  })
  const channel = client.channel(topic, {
    config: { broadcast: { self: true, ack: false }, ...(presenceKey ? { presence: { key: presenceKey } } : {}) },
  })
  if (onBroadcast) channel.on('broadcast', { event: '*' }, onBroadcast)
  const started = Date.now()
  const status = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve('TIMED_OUT'), 10000)
    channel.subscribe((s) => {
      if (['SUBSCRIBED', 'CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(s)) {
        clearTimeout(timer)
        resolve(s)
      }
    })
  })
  return { client, channel, status, ms: Date.now() - started }
}
const send = async (joined, event, payload) => {
  messages++
  return joined.channel.send({ type: 'broadcast', event, payload })
}
const leave = async (...joined) => {
  for (const j of joined) {
    if (!j) continue
    await j.client.removeChannel(j.channel).catch(() => {})
    await j.client.realtime.disconnect()
  }
}

async function main() {
  let boardId = env('RT_BOARD')
  if (!boardId) {
    const r = await rest('/rest/v1/boards?select=id&title=like.redteam-clean-*&limit=1')
    boardId = Array.isArray(r.json) ? r.json[0]?.id : ''
    if (!boardId) setup('no RT_BOARD and no redteam-clean board found: give a published board id in RT_BOARD')
  }
  const probe = await rest(`/rest/v1/boards?select=id,rows,cols&id=eq.${encodeURIComponent(boardId)}`)
  const dims = Array.isArray(probe.json) ? probe.json[0] : null
  if (!dims) setup(`board ${boardId} is not readable as a published board`)
  let sessionId = env('RT_SESSION')
  if (!sessionId) {
    sessionId = randomUUID()
    const r = await rest('/rest/v1/solver_sessions', {
      method: 'POST',
      body: { id: sessionId, board_id: boardId, filled_cells: {} },
    })
    if (r.status !== 201) setup(`control failed: a session cannot be created (${r.status})`)
    made.sessions.push(sessionId)
  }

  // --- 1. Made-up channels (known, ADR 0050)
  note('## 1. Made-up channels')
  const fakeId = randomUUID()
  const fakeSession = await join(`session-${fakeId}`)
  const fakePresence = await join(`presence:${fakeId}`, { presenceKey: `redteam-${fakeId.slice(0, 8)}` })
  if (fakeSession.status !== 'SUBSCRIBED' || fakePresence.status !== 'SUBSCRIBED')
    setup(`control failed: could not join Realtime channels (${fakeSession.status}, ${fakePresence.status})`)
  await send(fakeSession, 'flash', { keys: ['0,0'] })
  await fakePresence.channel.track({ clientId: 'redteam', name: 'Rtmadeup' })
  messages++
  info(
    `a channel with a made-up name is accepted without any check (joined in ${fakeSession.ms} ms and ${fakePresence.ms} ms): as designed in ADR 0050`
  )
  await leave(fakeSession, fakePresence)

  // --- 2. A real game page, with forged messages sent to it
  note('## 2. Forged messages to a real game page')
  const browser = await chromium.launch()
  open.browser = browser
  const forgers = []
  let flashClient
  try {
    const context = await browser.newContext({ serviceWorkers: 'block' })
    await context.route(/^https?:\/\/[^/]*\.supabase\.co\//, (route) => {
      const host = new URL(route.request().url()).host
      if (host === envHost) return route.continue()
      guardTripped = host
      return route.abort()
    })
    await context.addInitScript(() => {
      window.__csp = []
      document.addEventListener('securitypolicyviolation', (e) =>
        window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`)
      )
    })
    const page = await context.newPage()
    const seen = { dialogs: [], errors: [], presenceFrames: 0, getSession: 0 }
    page.on('dialog', (d) => {
      seen.dialogs.push(d.message())
      d.dismiss().catch(() => {})
    })
    page.on('pageerror', (e) => seen.errors.push(String(e?.message ?? e)))
    page.on('request', (r) => {
      if (r.url().includes('/rpc/get_session')) seen.getSession++
    })
    page.on('websocket', (ws) => {
      const wsHost = new URL(ws.url()).host
      if (wsHost !== envHost) guardTripped = wsHost
      ws.on('framesent', (f) => {
        const text = typeof f.payload === 'string' ? f.payload : ''
        if (text.includes('"presence"') && text.includes('"track"')) seen.presenceFrames++
      })
    })
    await page.goto(`${siteUrl}/b/${boardId}/s#${sessionId}`, { waitUntil: 'load', timeout: 20000 })
    await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {})
    await page.waitForTimeout(1500)
    const identity = await page.evaluate((id) => {
      try {
        return JSON.parse(localStorage.getItem(`player:${id}`) ?? 'null')
      } catch {
        return null
      }
    }, sessionId)
    if (!identity?.clientId || !identity?.name)
      setup('control failed: the game page did not pick a player name (not a game page?)')
    const bodyText = () => page.evaluate(() => document.body.innerText)
    const flashed = () => page.evaluate(() => document.querySelectorAll('.sv-cell.is-right').length)

    flashClient = await join(`session-${sessionId}`)
    open.joined.push(flashClient)
    if (flashClient.status !== 'SUBSCRIBED')
      setup(`control failed: the forger cannot join the game channel (${flashClient.status})`)

    // 2a. flash
    note('### flash')
    const every = []
    for (let r = 0; r < dims.rows; r++) for (let c = 0; c < dims.cols; c++) every.push(`${r},${c}`)
    await send(flashClient, 'flash', { keys: every })
    await sleep(500)
    const shown = await flashed()
    if (shown === 0) setup('control failed: a valid flash did not light any cell of the page')
    pass(`control: a valid flash lights ${shown} cell(s)`)
    await sleep(1200)
    const many = Array.from({ length: 442 }, (_, i) => `${Math.floor(i / 21)},${i % 21}`)
    const cases = [
      ['442 keys (one over the largest board)', { keys: many }],
      ['key __proto__', { keys: ['__proto__'] }],
      ['key constructor', { keys: ['constructor'] }],
      ['key with three numbers', { keys: ['0,0,0'] }],
      ['negative key', { keys: ['-1,0'] }],
      ['key outside the board', { keys: ['99,99'] }],
      ['numbers instead of strings', { keys: [0, 1] }],
      ['nested objects', { keys: [{ a: { b: '0,0' } }] }],
      ['a 10 KB string as a key', { keys: ['0,'.repeat(5000)] }],
      ['keys is a string', { keys: '0,0' }],
      ['keys is an object with __proto__', { keys: JSON.parse('{"__proto__":{"0,0":true}}') }],
      ['null payload', null],
      ['array payload', ['0,0']],
      ['empty payload', {}],
    ]
    for (const [label, payload] of cases) {
      await send(flashClient, 'flash', payload)
      await sleep(550)
      const n = await flashed()
      check(n === 0, `flash with ${label} lights nothing`, n ? `${n} cell(s) lit` : '')
    }
    check((await bodyText()).trim().length > 0, 'the page still renders after the flash cases')

    // 2b. presence: one forger client per entry, so each stays within the presence update limit
    note('### presence')
    const ownId = identity.clientId
    const entries = [
      ['valid name', 'redteam-ok-1', { clientId: 'redteam-ok-1', name: 'Rtzorba' }, 'Rtzorba', true],
      ['HTML in the name', 'redteam-x-1', { clientId: 'redteam-x-1', name: T_IMG }, 'onerror', false],
      [
        'script in the name',
        'redteam-x-2',
        { clientId: 'redteam-x-2', name: '"><script>window.__xss=1</script>' },
        '__xss=1',
        false,
      ],
      ['a 10 KB name', 'redteam-x-3', { clientId: 'redteam-x-3', name: `Rtlong${'x'.repeat(10000)}` }, 'Rtlong', false],
      ['a bidi override in the name', 'redteam-x-4', { clientId: 'redteam-x-4', name: 'Rt\u202eevil' }, 'evil', false],
      ['an empty name', 'redteam-x-5', { clientId: 'redteam-x-5', name: '' }, null, false],
      ['a number as the name', 'redteam-x-6', { clientId: 'redteam-x-6', name: 123456 }, null, false],
      ['clientId __proto__', '__proto__', { clientId: '__proto__', name: 'Rtproto' }, 'Rtproto', null],
      ['clientId of the page itself', 'redteam-x-7', { clientId: ownId, name: 'Rthijack' }, 'Rthijack', false],
      ['clientId that is not a string', 'redteam-x-8', { clientId: { a: 1 }, name: 'Rtobject' }, 'Rtobject', false],
      [
        'the same name as the page, smaller clientId',
        'redteam-x-9',
        { clientId: '0', name: identity.name },
        null,
        null,
      ],
    ]
    const phase = Date.now()
    const presenceBefore = seen.presenceFrames
    for (const [, key, meta] of entries) {
      const j = await join(`presence:${sessionId}`, { presenceKey: key })
      forgers.push(j)
      open.joined.push(j)
      if (j.status !== 'SUBSCRIBED') {
        skip(`a forger could not join (${j.status})`)
        continue
      }
      await j.channel.track(meta)
      messages++
      await sleep(400)
    }
    await sleep(2500)
    const text = await bodyText()
    for (const [label, , , needle, mustShow] of entries) {
      if (needle === null || mustShow === null) continue
      const present = text.includes(needle)
      if (mustShow) check(present, `${label}: shown as a player`, present ? '' : 'not shown')
      else check(!present, `${label}: not shown`, present ? 'it is on the page' : '')
    }
    const renames = seen.presenceFrames - presenceBefore
    check(
      renames <= 4,
      'the page does not loop on a name clash (its own presence updates after the forgery)',
      `${renames} in ${Math.round((Date.now() - phase) / 1000)}s`
    )
    const after = await page.evaluate(
      (id) => JSON.parse(localStorage.getItem(`player:${id}`) ?? 'null')?.clientId,
      sessionId
    )
    check(after === ownId, 'the page kept its own client id')

    // 2c. state signals
    note('### state')
    const getBefore = seen.getSession
    const t0 = Date.now()
    for (let i = 0; i < 20; i++) {
      await send(flashClient, 'state', {})
      await sleep(250)
    }
    await sleep(1500)
    const reads = seen.getSession - getBefore
    const secs = (Date.now() - t0) / 1000
    info(`20 forged state signals in ${secs.toFixed(1)}s made the page call get_session ${reads} time(s)`)
    check(
      reads <= Math.ceil(secs * 6),
      'the page reads the session at most about 6 times a second',
      `${(reads / secs).toFixed(1)} a second`
    )

    // 2d. What the page looks like at the end
    note('### the page after all of it')
    const final = await page.evaluate(
      (selector) => ({
        xss: window.__xss ?? null,
        csp: window.__csp ?? [],
        injected: [...document.body.querySelectorAll(selector)].map((el) => el.tagName.toLowerCase()),
      }),
      INJECTED
    )
    check(seen.dialogs.length === 0, 'no dialog opened', seen.dialogs.length ? `${seen.dialogs.length}` : '')
    check(final.xss === null, 'window.__xss was not set')
    check(final.csp.length === 0, 'no CSP violation', final.csp.slice(0, 2).join(' | '))
    check(final.injected.length === 0, 'no injected element', final.injected.slice(0, 4).join(', '))
    check(seen.errors.length === 0, 'no JavaScript error on the page', seen.errors[0]?.slice(0, 100) ?? '')
    check((await bodyText()).trim().length > 0, 'the page is not blank')
    check(guardTripped === null, 'no request went to another Supabase host', guardTripped ?? '')
  } finally {
    await leave(flashClient, ...forgers)
    await browser.close().catch(() => {})
  }
}

async function finish(code) {
  note(`\n${failures} finding(s). About ${messages} Realtime messages sent.`)
  note('\n## Left behind')
  note(
    made.sessions.length
      ? `1 empty session: delete from solver_sessions where id = '${made.sessions[0]}';`
      : 'nothing (an existing session was used)'
  )
  note('\n## Afterwards (manual): Supabase usage page, Realtime messages and connections')
  mkdirSync(dirname(notesPath), { recursive: true })
  writeFileSync(notesPath, `# RT 6/8 realtime forgery: ${envHost}\n\n${lines.join('\n')}\n`)
  console.log(lines.join('\n'))
  // Close what is still open, so the page does not stay joined to the real session; never wait long for it
  await Promise.race([Promise.allSettled([leave(...open.joined), open.browser?.close()]), sleep(4000)])
  process.exit(code)
}
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    note(`\nINTERRUPTED by ${signal}`)
    finish(2)
  })
}

let exitCode = 0
const hardStop = setTimeout(() => {
  note('\nSETUP PROBLEM: the run took longer than expected and was stopped')
  finish(2)
}, DEADLINE_MS + 30000)
try {
  await main()
} catch (e) {
  note(`\nSETUP PROBLEM: ${e?.message ?? e}`)
  // Findings already made are not hidden behind a setup problem
  exitCode = failures > 0 ? 1 : 2
  if (failures > 0) note('(the run stopped early; the findings above stand)')
}
clearTimeout(hardStop)
if (exitCode === 0 && failures > 0) exitCode = 1
await finish(exitCode)
