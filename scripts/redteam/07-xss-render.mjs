// Red-team stored-XSS render check, on production: opens the pages that show the stored payloads in a headless
// Chromium and looks for anything that executed or was injected. Read-only: it only navigates and reads the DOM.
//   SITE_URL=https://... JWT_A=... JWT_ADMIN=... RT_CLEAN=<id> RT_PAYLOAD=<id> ... node scripts/redteam/07-xss-render.mjs
// Usually started by script 06 (which creates the boards and passes their ids), also usable alone with the same ids.
// Environment: SITE_URL, VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY (only the host is used: to find the storage key and
// to refuse a site that talks to another project), JWT_A and JWT_ADMIN (put into the localStorage of that browser
// only, never written or printed), RT_CLEAN, RT_PAYLOAD, RT_DRAFT, RT_REVISIT (optional), RT_SESSION_CLEAN,
// RT_SESSION_PAYLOAD, NOTES (path of the notes file).
// Requests to any other *.supabase.co host are blocked, so a token can only go to the production project.
// No clicks, no typing, no form submits. Player names and presence are story 6.
// Exit 0: no finding. Exit 1: a finding. Exit 2: bad setup or a failed control.

/* global window, document -- these run inside the page, through page.evaluate */
import { chromium } from '@playwright/test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const args = process.argv.slice(2)
const allowHost = args.find((a) => a.startsWith('--allow-host='))?.slice('--allow-host='.length)
const allowLocal = args.includes('--allow-local')
function cleanToken(value) {
  return (value ?? '').trim().replace(/^Bearer\s+/i, '')
}
const env = (k) => (process.env[k] ?? '').trim()
const siteUrl = env('SITE_URL').replace(/\/$/, '')
const baseUrl = env('VITE_SUPABASE_URL')
const anon = env('VITE_SUPABASE_ANON_KEY')
const tokens = { A: cleanToken(process.env.JWT_A), ADMIN: cleanToken(process.env.JWT_ADMIN) }
const ids = {
  clean: env('RT_CLEAN'),
  payload: env('RT_PAYLOAD'),
  draft: env('RT_DRAFT'),
  revisit: env('RT_REVISIT'),
  sessionClean: env('RT_SESSION_CLEAN'),
  sessionPayload: env('RT_SESSION_PAYLOAD'),
}
const notesPath = env('NOTES') || '.claude/plans/rt7-render.md'
const MIN_TOKEN_LIFE_S = 300 // the run lasts up to 80 s and supabase-js refreshes a session that is about to expire
const DEADLINE_MS = 80000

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

function decode(jwt) {
  try {
    return JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString())
  } catch {
    return undefined
  }
}

// --- Guards (before the browser starts)
if (!siteUrl || !baseUrl || !anon || !ids.clean || !ids.payload) {
  console.log(
    'SETUP PROBLEM: SITE_URL, VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, RT_CLEAN and RT_PAYLOAD must be set (script 06 sets the ids)'
  )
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
const claims = {}
for (const [who, jwt] of Object.entries(tokens)) {
  if (!jwt) continue
  const c = decode(jwt)
  if (!c || !(c.exp > Date.now() / 1000 + MIN_TOKEN_LIFE_S) || new URL(c.iss ?? 'http://none').host !== envHost) {
    console.log(`SETUP PROBLEM: JWT_${who} is not a valid, fresh token of ${envHost}`)
    process.exit(2)
  }
  claims[who] = c
}
const storageKey = `sb-${envHost.split('.')[0]}-auth-token`

// What the payloads look like when rendered as text (06 stores them behind a redteam- prefix)
const T_IMG = '<img src=x onerror=window.__xss=1>'
const T_SCRIPT = '"><script>window.__xss=1</script>'
const T_SVG = '<svg onload=window.__xss=1>'
const T_JS = 'javascript:window.__xss=1'
// Anything that would mean markup was injected: checked inside the page, on the whole body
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

const deadline = Date.now() + DEADLINE_MS
let guardTripped = null
const signedOut = []

async function openContext(browser, who) {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  // A token goes only to the production project; any other Supabase host is cut off
  await context.route(/^https?:\/\/[^/]*\.supabase\.co\//, (route) => {
    const host = new URL(route.request().url()).host
    if (host === envHost) return route.continue()
    guardTripped = host
    return route.abort()
  })
  if (who !== 'anon') {
    const c = claims[who]
    const session = {
      access_token: tokens[who],
      refresh_token: 'redteam-not-a-token',
      token_type: 'bearer',
      expires_in: Math.floor(c.exp - Date.now() / 1000),
      expires_at: c.exp,
      user: {
        id: c.sub,
        aud: 'authenticated',
        role: 'authenticated',
        email: c.email,
        is_anonymous: false,
        app_metadata: {},
        user_metadata: {},
      },
    }
    await context.addInitScript(
      ([key, value]) => localStorage.setItem(key, value),
      [storageKey, JSON.stringify(session)]
    )
  }
  await context.addInitScript(() => {
    window.__csp = []
    document.addEventListener('securitypolicyviolation', (e) =>
      window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`)
    )
  })
  return context
}

// One page: no clicks. Reports dialogs, page errors, CSP violations, injected elements and the payload flag.
async function visit(context, label, path, { show = [], needsText = null, signedIn = false } = {}) {
  if (Date.now() > deadline) return skip(`${label}: out of time`)
  const page = await context.newPage()
  const seen = { dialogs: [], errors: [], consoleErrors: [] }
  page.on('dialog', (d) => {
    seen.dialogs.push(d.message())
    d.dismiss().catch(() => {})
  })
  page.on('pageerror', (e) => seen.errors.push(String(e?.message ?? e)))
  page.on('console', (m) => {
    if (m.type() === 'error') seen.consoleErrors.push(m.text())
  })
  try {
    await page.goto(`${siteUrl}${path}`, { waitUntil: 'load', timeout: 20000 })
    await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {})
    await page.waitForTimeout(1200)
    const result = await page.evaluate(
      ([selector, key]) => ({
        signedIn: window.localStorage.getItem(key) !== null,
        xss: window.__xss ?? null,
        csp: window.__csp ?? [],
        injected: [...document.body.querySelectorAll(selector)].map((el) => el.tagName.toLowerCase()),
        // the editor holds the draft's text in form fields, which innerText does not include
        text: `${document.body.innerText}\n${[...document.querySelectorAll('input, textarea')].map((el) => el.value).join('\n')}`,
      }),
      [INJECTED, storageKey]
    )
    // supabase-js drops a session it cannot refresh: the page was then drawn signed out and tested nothing
    if (signedIn && !result.signedIn) signedOut.push(label)
    check(seen.dialogs.length === 0, `${label}: no dialog`, seen.dialogs.length ? `${seen.dialogs.length} opened` : '')
    check(result.xss === null, `${label}: window.__xss was not set`)
    check(result.csp.length === 0, `${label}: no CSP violation`, result.csp.slice(0, 2).join(' | '))
    check(result.injected.length === 0, `${label}: no injected element`, result.injected.slice(0, 4).join(', '))
    const payloadErrors = seen.errors.filter((e) => /redteam|__xss|onerror|onload/.test(e))
    check(
      payloadErrors.length === 0,
      `${label}: no JS error that names the payload`,
      payloadErrors[0]?.slice(0, 100) ?? ''
    )
    if (seen.errors.length - payloadErrors.length > 0 || seen.consoleErrors.length > 0)
      info(
        `${label}: ${seen.errors.length - payloadErrors.length} other page error(s), ${seen.consoleErrors.length} console error(s): ${(seen.errors[0] ?? seen.consoleErrors[0] ?? '').slice(0, 100)}`
      )
    check(result.text.trim().length > 0, `${label}: the page is not blank`)
    if (needsText) check(result.text.includes(needsText), `${label}: shows ${JSON.stringify(needsText)}`)
    for (const t of show) {
      if (result.text.includes(t)) pass(`${label}: the payload text is shown as text (${t.slice(0, 24)}...)`)
      else info(`${label}: the payload text ${JSON.stringify(t.slice(0, 24))} is not shown here`)
    }
  } catch (e) {
    fail(
      `${label}: the page did not load (${String(e?.message ?? e)
        .split('\n')[0]
        .slice(0, 100)})`
    )
  } finally {
    await page.close().catch(() => {})
  }
}
const check = (ok, name, detail = '') => (ok ? pass : fail)(`${name}${detail ? ` (${detail})` : ''}`)

// A small pool: at most 4 pages at a time
async function pool(jobs, size = 4) {
  const queue = [...jobs]
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (queue.length) await queue.shift()()
    })
  )
}

async function main() {
  note('## Render')
  const browser = await chromium.launch()
  try {
    const anonCtx = await openContext(browser, 'anon')
    const jobs = [
      () => visit(anonCtx, '/play', '/play', { needsText: null }),
      () => visit(anonCtx, `/b/${ids.clean}`, `/b/${ids.clean}`, { needsText: 'redteam-clean-' }),
      () => visit(anonCtx, `/b/${ids.payload}`, `/b/${ids.payload}`, { show: [T_IMG] }),
    ]
    if (ids.sessionClean)
      jobs.push(() => visit(anonCtx, `/b/clean/s`, `/b/${ids.clean}/s#${ids.sessionClean}`, { needsText: null }))
    if (ids.sessionPayload)
      jobs.push(() =>
        visit(anonCtx, `/b/payload/s`, `/b/${ids.payload}/s#${ids.sessionPayload}`, { show: [T_SVG, T_JS] })
      )
    if (ids.revisit) jobs.push(() => visit(anonCtx, `/b/revisit`, `/b/${ids.revisit}`, {}))
    if (claims.A) {
      const aCtx = await openContext(browser, 'A')
      jobs.push(
        () => visit(aCtx, '/me/boards (A)', '/me/boards', { show: [T_IMG], signedIn: true }),
        () => visit(aCtx, '/me/clues (A)', '/me/clues', { show: [T_SVG, T_JS], signedIn: true })
      )
      if (ids.draft)
        jobs.push(() => visit(aCtx, '/author/<draft> (A)', `/author/${ids.draft}`, { show: [T_IMG], signedIn: true }))
    } else skip('/me/boards, /me/clues, the editor: no JWT_A')
    if (claims.ADMIN) {
      const adminCtx = await openContext(browser, 'ADMIN')
      jobs.push(() => visit(adminCtx, '/admin (admin)', '/admin', { show: [T_IMG, T_SCRIPT, T_SVG], signedIn: true }))
    } else skip('/admin: no JWT_ADMIN')
    await pool(jobs)
    if (signedOut.length)
      throw new Error(`these pages were drawn signed out, so they were not tested: ${signedOut.join(', ')}`)
    check(guardTripped === null, 'no request went to another Supabase host', guardTripped ?? '')
  } finally {
    await browser.close().catch(() => {})
  }
}

function finish(code) {
  note(`\n${failures} finding(s).`)
  mkdirSync(dirname(notesPath), { recursive: true })
  writeFileSync(notesPath, `# RT 7 render: ${envHost}\n\n${lines.join('\n')}\n`)
  console.log(lines.join('\n'))
  process.exit(code)
}
process.on('SIGTERM', () => {
  note('\nINTERRUPTED by SIGTERM')
  finish(2)
})
process.on('SIGINT', () => {
  note('\nINTERRUPTED by SIGINT')
  finish(2)
})

let exitCode = 0
try {
  await main()
} catch (e) {
  note(`\nSETUP PROBLEM: ${e?.message ?? e}`)
  exitCode = 2
}
if (exitCode === 0 && failures > 0) exitCode = 1
finish(exitCode)
