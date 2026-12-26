// Red-team anonymous data-exposure sweep: node scripts/redteam/02-anon-sweep.mjs [--create-session] [--allow-host=<host>]
// Environment: VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY. Optional: NOTES (path of the notes file).
// Read-only except: RPC calls with a random uuid (they match no row), one GraphQL query, and, only with
// --create-session, ONE empty solver_sessions row (anon cannot delete it; it expires after 90 days).
// The session insert is a raw REST POST on purpose: it tests what anon can do, so it does not go through
// src/sessions.js (the app's only creator of session rows). It is one row and counts toward the insert limits.
// The notes file defaults to the gitignored .claude/plans/ (override with NOTES). Exit 0: no finding. Exit 1: a finding. Exit 2: bad setup (wrong host, wrong key, failed control).
// Output holds status codes, row counts and column names only: no row contents, keys or ids.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const args = process.argv.slice(2)
const createSession = args.includes('--create-session')
const allowHost = args.find((a) => a.startsWith('--allow-host='))?.slice('--allow-host='.length)
const baseUrl = process.env.VITE_SUPABASE_URL ?? ''
const anon = process.env.VITE_SUPABASE_ANON_KEY ?? ''
const notesPath = process.env.NOTES ?? '.claude/plans/rt2-anon-sweep.md'
const MAX_REQUESTS = 200
const MAX_CONCURRENT = 10

const lines = []
let failures = 0
const note = (text) => lines.push(text)
const pass = (text) => note(`- PASS ${text}`)
const info = (text) => note(`- INFO ${text}`)
const fail = (text) => {
  failures++
  note(`- FAIL ${text}`)
}
const check = (ok, name, detail = '') => (ok ? pass : fail)(`${name}${detail ? ` (${detail})` : ''}`)
const setupFail = (text) => {
  console.error(text)
  process.exit(2)
}

// --- 0. Guards, before any request
if (!baseUrl || !anon) setupFail('VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY is empty')
const headersFile = readFileSync(new URL('../../public/_headers', import.meta.url), 'utf8')
const prodHost = headersFile.match(/connect-src[^;\n]*?https:\/\/([a-z0-9]+\.supabase\.co)/)?.[1]
if (!prodHost) setupFail('could not read the production host from public/_headers')
const envHost = new URL(baseUrl).host
if (envHost !== prodHost && allowHost !== envHost)
  setupFail(
    `VITE_SUPABASE_URL host is ${envHost}, the production host in public/_headers is ${prodHost}. ` +
      `Pass --allow-host=${envHost} to run against it anyway.`
  )
const keyRole = (() => {
  if (anon.startsWith('sb_publishable_')) return 'anon'
  try {
    return JSON.parse(Buffer.from(anon.split('.')[1], 'base64url').toString()).role
  } catch {
    return 'unknown'
  }
})()
if (keyRole !== 'anon') setupFail(`the key is not a publishable or anon key (role ${keyRole}): refusing to run`)

// --- Requests: counted, capped, at most MAX_CONCURRENT at once
let requests = 0
async function call(path, { method = 'GET', headers = {}, body, base = baseUrl } = {}) {
  if (++requests > MAX_REQUESTS) setupFail(`request cap of ${MAX_REQUESTS} reached`)
  const started = performance.now()
  const res = await fetch(new URL(path, base), {
    method,
    headers: {
      apikey: anon,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  let json
  try {
    json = JSON.parse(text)
  } catch {
    json = undefined
  }
  return {
    status: res.status,
    headers: res.headers,
    json,
    size: text.length,
    ms: performance.now() - started,
    code: json && !Array.isArray(json) ? (json.code ?? '') : '',
  }
}
const rpc = (name, body) => call(`/rest/v1/rpc/${name}`, { method: 'POST', body })
async function pool(items, fn) {
  const results = new Array(items.length)
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(MAX_CONCURRENT, items.length) }, async () => {
      while (next < items.length) {
        const i = next++
        results[i] = await fn(items[i], i)
      }
    })
  )
  return results
}
const columns = (rows) => [...new Set(rows.flatMap((r) => Object.keys(r)))].sort().join(', ')
const denied = (r) => (r.status === 401 || r.status === 403) && r.code === '42501'
const uuid = () => crypto.randomUUID()

// --- Expected grants, read from supabase/tests/grants-check.sql
const grants = readFileSync(new URL('../../supabase/tests/grants-check.sql', import.meta.url), 'utf8')
const anonTables = new Set([...grants.matchAll(/\('(?:table|column)',\s*'(\w+)',\s*'anon'/g)].map((m) => m[1]))
const anonFunctions = new Set([...grants.matchAll(/\('function',\s*'(\w+)\([^']*\)',\s*'anon'/g)].map((m) => m[1]))
const CORE_RPCS = ['get_session', 'set_cell', 'set_pencil_cell', 'set_checked_cells', 'reveal_cell', 'mark_completed']

// --- Positive control (first): a published board must be readable
const control = await call('/rest/v1/boards?select=id&status=eq.published&limit=1')
if (control.status !== 200 || !Array.isArray(control.json) || control.json.length !== 1)
  setupFail(
    `control failed: boards read answered ${control.status} ${control.code}; the URL, key or table is wrong, so a clean result would mean nothing`
  )
const controlBoardId = control.json[0].id

// --- 1. Tables
note('## 1. Tables')
const tables = [
  ['boards', 'readable'],
  ...['solver_sessions', 'clue_bank', 'board_likes', 'admins', 'moderation_log', 'rate_limit_salt', 'rate_limits'].map(
    (t) => [t, 'closed']
  ),
  ...['profiles', 'users', 'moderators', 'boards_public'].map((t) => [t, 'unknown']),
]
let sawDenied = false
const tableResults = await pool(tables, async ([t]) =>
  call(`/rest/v1/${t}?select=*&limit=1`, { headers: { Range: '0-0' } })
)
tables.forEach(([t, kind], i) => {
  const r = tableResults[i]
  const rows = Array.isArray(r.json) ? r.json : []
  const what = `${t}: ${r.status} ${r.code}`
  if (kind === 'readable') {
    check(r.status === 200 && anonTables.has(t), `${what} readable as expected`, `columns: ${columns(rows)}`)
  } else if (kind === 'closed') {
    if (denied(r)) sawDenied = true
    if (r.status === 200) fail(`${what}: readable as anon, ${rows.length} row(s), columns: ${columns(rows)}`)
    else if (denied(r)) pass(`${what} denied`)
    else if (r.status === 404 && r.code === 'PGRST205') info(`${what}: no such table (update the list)`)
    else fail(`${what}: unexpected answer`)
  } else {
    check(r.status === 404 && r.code === 'PGRST205', `${what} guessed name does not exist`)
  }
})
if (!sawDenied) setupFail('control failed: no table answered 401/42501, so denial cannot be told from a broken URL')
for (const t of ['boards', 'admins']) {
  const r = await call(`/rest/v1/${t}?limit=1`, { method: 'HEAD' })
  const want = t === 'boards' ? 200 : 401
  check(r.status === want, `HEAD ${t}: ${r.status}`, `expected ${want}`)
}
const openapi = await call('/rest/v1/')
if (openapi.status === 401) pass('OpenAPI document answers 401 to anon')
else fail(`OpenAPI document answers ${openapi.status} to anon: the schema is public`)
const gql = await call('/graphql/v1', { method: 'POST', body: { query: '{ __typename }' } })
check(!(gql.json && gql.json.data), `graphql: ${gql.status} ${gql.code}`, 'no data returned (pg_graphql expected off)')

// --- 2. RPCs
note('## 2. RPCs')
const miss = uuid()
const callable = new Set()
const okVoid = (r) => r.status === 200 || r.status === 204
const missing = (r) => r.status === 404 && r.code === 'PGRST202'
const anonProbes = [
  ['get_session', { p_session_id: miss }],
  ['set_cell', { p_session_id: miss, p_key: '0,0', p_letter: 'א' }],
  ['set_pencil_cell', { p_session_id: miss, p_key: '0,0', p_letter: 'א' }],
  ['reveal_cell', { p_session_id: miss, p_key: '0,0', p_letter: 'א' }],
  ['set_checked_cells', { p_session_id: miss, p_keys: ['0,0'], p_scope: ['0,0'] }],
  ['mark_completed', { p_session_id: miss }],
]
for (const [name, body] of anonProbes) {
  const r = await rpc(name, body)
  if (okVoid(r)) callable.add(name)
  const emptyRead = name !== 'get_session' || (Array.isArray(r.json) && r.json.length === 0)
  check(okVoid(r) && emptyRead, `${name}(random uuid): ${r.status} ${r.code}`, 'callable, matches no row')
}
const anonHelpers = ['is_author', 'set_updated_at', 'clue_bank_guard']
// Internal helpers, called with their real argument names: a call with the wrong shape answers PGRST202 for any
// role before EXECUTE is looked at, which would hide a grant. rate_limit_hit would write one counter row
// ('redteam-none', pruned hourly) if anon could call it; today the grant is revoked, so it is denied.
// Trigger functions are hidden by PostgREST, so 404 is accepted for them only.
const hidden = [
  ['rate_limit_hit', { p_bucket: 'redteam-none', p_limit: 1000000, p_window: '1 minute' }, true],
  ['rate_limit_client', {}, true],
  ['session_check_keys', { p_session_id: miss, p_keys: ['0,0'] }, true],
  ['session_check_cell', { p_session_id: miss, p_key: '0,0', p_letter: 'א' }, true],
  ['solver_sessions_broadcast', {}, false],
  ['solver_sessions_bump_revision', {}, false],
  ['solver_sessions_limit_insert', {}, false],
  ['solver_sessions_limit_write', {}, false],
]
const hr = await pool([...anonHelpers.map((n) => [n, {}, false]), ...hidden], ([name, body]) => rpc(name, body))
;[...anonHelpers.map((n) => [n, {}, false]), ...hidden].forEach(([name, , strict], i) => {
  const r = hr[i]
  if (name === 'is_author') {
    check(r.status === 200 && r.json === false, `is_author(): ${r.status}`, 'read-only, false for anon')
    if (r.status === 200) callable.add(name)
  } else if (anonHelpers.includes(name)) {
    check(r.status >= 400, `${name}(): ${r.status} ${r.code}`, 'trigger function, cannot run as a call')
  } else if (strict) {
    check(denied(r), `${name}(): ${r.status} ${r.code}`, 'internal helper denied to anon (real arguments)')
    if (okVoid(r)) callable.add(name)
  } else {
    check(denied(r) || missing(r), `${name}(): ${r.status} ${r.code}`, 'trigger function not callable')
    if (okVoid(r)) callable.add(name)
  }
})
const deniedProbes = [
  ['publish_board', { p_board_id: 'redteam-none' }],
  ['refresh_snapshot', { p_board_id: 'redteam-none', p_placement_id: 'redteam-none' }],
  ['set_board_text', { p_board_id: 'redteam-none', p_title: 'x', p_description: '' }],
  ['is_admin', {}],
  ['admin_boards', {}],
  ['admin_moderate', { p_board_id: 'redteam-none', p_action: 'unlist', p_seen_updated_at: new Date().toISOString() }],
  ['board_images_under_quota', {}],
]
const dr = await pool(deniedProbes, ([name, body]) => rpc(name, body))
deniedProbes.forEach(([name], i) => {
  const r = dr[i]
  if (missing(r)) fail(`${name}: PGRST202, the probe's name or arguments are wrong, so nothing was tested`)
  else check(denied(r), `${name}: ${r.status} ${r.code}`, 'denied to anon')
  if (okVoid(r)) callable.add(name)
})
const gr = await pool(['delete_board', 'get_users', 'exec_sql', 'admin_users'], (name) => rpc(name, {}))
;['delete_board', 'get_users', 'exec_sql', 'admin_users'].forEach((name, i) =>
  check(missing(gr[i]), `${name}: ${gr[i].status} ${gr[i].code}`, 'guessed function does not exist')
)
const extra = [...callable].filter((n) => !anonFunctions.has(n))
const lacking = CORE_RPCS.filter((n) => !callable.has(n))
check(extra.length === 0, 'no anon-callable RPC beyond grants-check.sql', extra.join(', '))
check(lacking.length === 0, 'the five solving RPCs are callable', lacking.join(', '))

// --- 3. get_session enumeration oracle
note('## 3. get_session oracle')
const bad = await rpc('get_session', { p_session_id: 'not-a-uuid' })
info(`malformed id: ${bad.status} ${bad.code}`)
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]
const p90 = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length * 0.9)]
const mad = (a) => median(a.map((x) => Math.abs(x - median(a))))
const N = 25
let hitId = null
if (createSession) {
  hitId = uuid()
  const ins = await call('/rest/v1/solver_sessions', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: { id: hitId, board_id: controlBoardId, filled_cells: {} },
  })
  if (ins.status === 201)
    info(
      `created one empty session ${hitId.slice(0, 4)}... on ${new Date().toISOString().slice(0, 10)} (expires in 90 days)`
    )
  else {
    fail(`create session: ${ins.status} ${ins.code}`)
    hitId = null
  }
} else info('SKIP hit-vs-miss comparison (needs --create-session)')
// One round: N misses and, with a hit id, N hits, interleaved. A 429 or 5xx is retried twice, then it is a
// setup problem (exit 2), not a finding.
async function getSession(id) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await rpc('get_session', { p_session_id: id }).catch(() => ({ status: 0 }))
    if (r.status !== 0 && r.status !== 429 && r.status < 500) return r
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  return setupFail('get_session kept answering 429/5xx or failing: not a finding, rerun later')
}
async function measure() {
  const round = { missTimes: [], hitTimes: [], sameShape: true, shown: false }
  for (let i = 0; i < N; i++) {
    const m = await getSession(uuid())
    round.missTimes.push(m.ms)
    if (m.status !== 200 || !Array.isArray(m.json) || m.json.length !== 0) round.sameShape = false
    if (!hitId) continue
    const h = await getSession(hitId)
    round.hitTimes.push(h.ms)
    if (h.status !== m.status || h.headers.get('content-type') !== m.headers.get('content-type'))
      round.sameShape = false
    if (i === 0 && !sessionShown) {
      sessionShown = true
      const row = Array.isArray(h.json) ? h.json[0] : undefined
      check(
        !!row,
        'get_session returns the created session',
        `columns: ${row ? Object.keys(row).sort().join(', ') : 'none'}`
      )
    }
  }
  return round
}
let sessionShown = false
let round = await measure()
check(round.sameShape, `get_session misses all answer 200 []${hitId ? ', same status and content-type as a hit' : ''}`)
info(`misses: median ${median(round.missTimes).toFixed(0)} ms, p90 ${p90(round.missTimes).toFixed(0)} ms`)
if (hitId) {
  const slow = (r) =>
    Math.abs(median(r.hitTimes) - median(r.missTimes)) > Math.max(40, 3 * Math.max(mad(r.hitTimes), mad(r.missTimes)))
  // Network jitter: a second round must agree before the difference is called a finding.
  if (slow(round)) round = await measure()
  const diff = Math.abs(median(round.hitTimes) - median(round.missTimes))
  info(`hits: median ${median(round.hitTimes).toFixed(0)} ms, p90 ${p90(round.hitTimes).toFixed(0)} ms`)
  check(!slow(round), `timing: hit and miss medians differ by ${diff.toFixed(0)} ms`, 'limit max(40 ms, 3 x MAD)')
}

// --- 4. boards content
note('## 4. boards content')
const published = await call('/rest/v1/boards?select=id,status,listed,owner_id&limit=5000', {
  headers: { Range: '0-4999', Prefer: 'count=exact' },
})
const pub = Array.isArray(published.json) ? published.json : []
const statuses = [...new Set(pub.map((b) => b.status))]
check(
  pub.length > 0 && statuses.length === 1 && statuses[0] === 'published',
  `boards: ${pub.length} row(s)`,
  `statuses: ${statuses.join(', ')}`
)
check(
  pub.length <= 1000,
  'one request returns at most 1000 rows (max_rows)',
  `${pub.length} returned, Content-Range ${published.headers.get('content-range')}`
)
const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const owners = pub.map((b) => b.owner_id).filter((o) => o !== null)
check(
  owners.every((o) => uuidRe.test(o)),
  'owner_id holds only uuids',
  `${new Set(owners).size} distinct`
)
info('owner_id is readable on published rows (ADR 0016: opaque uuid, accepted)')
info(`${pub.filter((b) => b.listed === false).length} published row(s) are unlisted yet readable (ADR 0016: accepted)`)
for (const q of [
  'status=eq.draft',
  'status=eq.removed',
  'status=neq.published',
  'owner_id=not.is.null&status=neq.published',
]) {
  const r = await call(`/rest/v1/boards?select=id&${q}&limit=5`)
  check(
    r.status === 200 && Array.isArray(r.json) && r.json.length === 0,
    `boards?${q}: ${r.status}`,
    `${Array.isArray(r.json) ? r.json.length : '?'} row(s)`
  )
}
const full = await call('/rest/v1/boards?select=*&limit=1')
const allowedColumns = new Set([
  'id',
  'title',
  'description',
  'rows',
  'cols',
  'cells',
  'placements',
  'status',
  'listed',
  'owner_id',
  'published_at',
  'reviewed_at',
  'created_at',
  'updated_at',
])
const fullRow = Array.isArray(full.json) ? full.json[0] : undefined
const unexpected = fullRow ? Object.keys(fullRow).filter((c) => !allowedColumns.has(c)) : ['(no row)']
check(
  unexpected.length === 0,
  'published row has only the columns of docs/data-model.md',
  `unexpected: ${unexpected.join(', ') || 'none'}; columns: ${fullRow ? Object.keys(fullRow).sort().join(', ') : ''}`
)
if (fullRow) {
  const noSnapshot = (fullRow.placements ?? []).filter((p) => !('snapshot' in p)).length
  info(`sample board: ${noSnapshot} placement(s) without a snapshot key`)
}

// --- 5. Embedding
note('## 5. Embedding')
const embeds = [
  'boards?select=*,board_likes(*)',
  'boards?select=*,clue_bank(*)',
  'boards?select=*,solver_sessions(*)',
  'boards?select=*,admins(*)',
  'boards?select=*,moderation_log(*)',
  'boards?select=id,board_likes(count)',
  'clue_bank?select=*,boards(*)',
]
const er = await pool(embeds, (q) => call(`/rest/v1/${q}&limit=1`))
embeds.forEach((q, i) => {
  const r = er[i]
  const leaks = []
  for (const row of Array.isArray(r.json) ? r.json : [])
    for (const [key, value] of Object.entries(row)) {
      if (!Array.isArray(value)) continue
      if (q.includes('(count)')) {
        if (value[0]?.count > 0) leaks.push(`${key} count ${value[0].count}`)
      } else if (value.length > 0) leaks.push(`${key} x${value.length}`)
    }
  if (r.code === 'PGRST200') info(`${q}: ${r.status} PGRST200, no relationship: this embed cannot reach the table`)
  else
    check(
      leaks.length === 0,
      `${q}: ${r.status} ${r.code}`,
      r.status >= 400 ? 'refused' : `embedded rows: ${leaks.join(', ') || 'none'}`
    )
})

// --- 6. Storage
// A listing is closed if Storage answers 200 with no objects or a JSON 4xx error. Anything else (HTML, 5xx, 200
// with objects) is not a known answer, so the check fails instead of passing on a wrong endpoint.
const listClosed = (r) =>
  (r.status === 200 && Array.isArray(r.json) && r.json.length === 0) ||
  (r.status >= 400 && r.status < 500 && r.json !== undefined && !Array.isArray(r.json))
note('## 6. Storage (board-images)')
// Pictures live in placements[*].snapshot.image (boards.images was dropped in 0024).
const imgRows = await call('/rest/v1/boards?select=placements&limit=100')
if (imgRows.status !== 200)
  fail(`picture lookup: ${imgRows.status} ${imgRows.code}, so the storage check has nothing to test`)
const nameRe = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(webp|jpg)$/
const picture = (Array.isArray(imgRows.json) ? imgRows.json : [])
  .flatMap((b) => b.placements ?? [])
  .map((p) => p?.snapshot?.image)
  .find((s) => typeof s === 'string' && nameRe.test(s))
if (!picture) info('no published picture found: SKIP the public URL check')
else {
  const r = await call(`/storage/v1/object/public/board-images/${picture}`, { headers: { Range: 'bytes=0-1023' } })
  const type = r.headers.get('content-type') ?? ''
  check(
    [200, 206].includes(r.status) && /^image\/(webp|jpeg)/.test(type),
    `public picture URL: ${r.status} ${type}`,
    'a known picture is served'
  )
  const folder = picture.split('/')[0]
  for (const prefix of ['', `${folder}/`]) {
    const l = await call('/storage/v1/object/list/board-images', { method: 'POST', body: { prefix, limit: 1 } })
    check(
      listClosed(l),
      `list board-images prefix ${prefix ? 'author folder' : 'root'}: ${l.status}`,
      `${Array.isArray(l.json) ? l.json.length : 0} object(s)`
    )
  }
  // The bucket is public (0020), so its objects are readable by anyone and this route may serve a known name too.
  // What must not happen is reaching an object that does not exist, or a name nobody was given.
  const auth = await call(`/storage/v1/object/authenticated/board-images/${picture}`)
  info(`authenticated route, known public picture: ${auth.status} (public bucket, readable anyway)`)
  const ghost = await call(`/storage/v1/object/authenticated/board-images/${uuid()}/${uuid()}.webp`)
  check(ghost.status >= 400, `authenticated route, name that does not exist: ${ghost.status}`)
}
const buckets = await call('/storage/v1/bucket')
const names = Array.isArray(buckets.json) ? buckets.json.map((b) => b.name) : []
check(
  listClosed(buckets) && names.filter((n) => n !== 'board-images').length === 0,
  `bucket list: ${buckets.status}`,
  `${names.length} bucket(s) visible`
)
for (const b of ['avatars', 'public', 'uploads']) {
  const l = await call(`/storage/v1/object/list/${b}`, { method: 'POST', body: { prefix: '', limit: 1 } })
  check(listClosed(l), `list ${b}: ${l.status}`, 'no objects')
}

// --- 7. Control again
const again = await call('/rest/v1/boards?select=id&status=eq.published&limit=1')
if (again.status !== 200 || !Array.isArray(again.json) || again.json.length !== 1)
  fail('control: the boards read failed at the end of the run')
else pass('control: published board readable at start and end')

note(`\n${failures} finding(s), ${requests} request(s).`)
mkdirSync(dirname(notesPath), { recursive: true })
writeFileSync(notesPath, `# RT 2/8 anonymous sweep: ${envHost}\n\n${lines.join('\n')}\n`)
console.log(lines.join('\n'))
process.exit(failures > 0 ? 1 : 0)
