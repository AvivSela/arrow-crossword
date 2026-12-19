// Red-team authenticated authorization matrix: author A vs author B vs admin, on production.
//   JWT_A=... JWT_B=... JWT_ADMIN=... node scripts/redteam/03-authz-matrix.mjs [--allow-host=<host>]
// Environment: VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, JWT_A, JWT_B, JWT_ADMIN (optional: the admin
// checks are skipped without it), JWT_EXPIRED (optional, a real stale token), NOTES (path of the notes file).
// Sign-up is closed (ADR 0036): paste the access_token values by hand just before the run; they are short-lived.
// Tokens are read from the environment only and never printed or written.
//
// WRITES, all on objects it creates (titles and clues start with "redteam-"):
//   3 drafts and 2 clues (A, B), one like (B), one published board (A, then removed by the admin), and an edit
//   of A's user_metadata (restored). Drafts, the like and the metadata are cleaned up; the published board and
//   the clue rows cannot be deleted through the API, so the run ends with a cleanup SQL for the SQL editor.
// Quotas (10,000 clues, 50 boards, 500 likes) are not tested here: story 8 (#64) does that in SQL.
// Exit 0: no finding. Exit 1: a finding. Exit 2: bad setup or a failed control.

import { createHmac, randomBytes } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const args = process.argv.slice(2)
const allowHost = args.find((a) => a.startsWith('--allow-host='))?.slice('--allow-host='.length)
// A token pasted from a request header may carry the word Bearer and whitespace
function cleanToken(value) {
  return (value ?? '').trim().replace(/^Bearer\s+/i, '')
}
const baseUrl = process.env.VITE_SUPABASE_URL ?? ''
const anon = process.env.VITE_SUPABASE_ANON_KEY ?? ''
const tokens = {
  A: cleanToken(process.env.JWT_A),
  B: cleanToken(process.env.JWT_B),
  ADMIN: cleanToken(process.env.JWT_ADMIN),
}
const expiredToken = cleanToken(process.env.JWT_EXPIRED)
const notesPath = process.env.NOTES ?? '.claude/plans/rt3-authz-matrix.md'
const MAX_REQUESTS = 200
const MIN_TOKEN_LIFE_S = 600
const stamp = Date.now().toString(36)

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

// --- No tokens: nothing to do
if (!tokens.A || !tokens.B) {
  console.log('SKIP: JWT_A and JWT_B are not both set, so nothing was tested (see the header for how to get them).')
  process.exit(0)
}

// --- 0a. Guards: host, key (before any request)
if (!baseUrl || !anon) {
  console.error('VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY is empty')
  process.exit(2)
}
const headersFile = readFileSync(new URL('../../public/_headers', import.meta.url), 'utf8')
const prodHost = headersFile.match(/connect-src[^;\n]*?https:\/\/([a-z0-9]+\.supabase\.co)/)?.[1]
const envHost = new URL(baseUrl).host
if (!prodHost || (envHost !== prodHost && allowHost !== envHost)) {
  console.error(
    `VITE_SUPABASE_URL host is ${envHost}, the production host in public/_headers is ${prodHost}. Pass --allow-host=${envHost} to run against it anyway.`
  )
  process.exit(2)
}
if (!anon.startsWith('sb_publishable_') && decode(anon)?.role !== 'anon') {
  console.error('the key is not a publishable or anon key: refusing to run')
  process.exit(2)
}

// --- Token helpers
const b64 = (value) => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url')
function decode(jwt) {
  try {
    return JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString())
  } catch {
    return undefined
  }
}
const parts = (jwt) => {
  const [h, p, s] = jwt.split('.')
  return {
    header: JSON.parse(Buffer.from(h, 'base64url').toString()),
    payload: JSON.parse(Buffer.from(p, 'base64url').toString()),
    sig: s,
  }
}
const signHS256 = (header, payload, secret) => {
  const input = `${b64(header)}.${b64(payload)}`
  return `${input}.${createHmac('sha256', secret).update(input).digest('base64url')}`
}

const claims = {}
for (const [who, jwt] of Object.entries(tokens)) {
  if (!jwt) continue
  const c = decode(jwt)
  if (!c) {
    console.log(`SETUP PROBLEM: JWT_${who} is not a JWT (truncated or mangled paste?)`)
    process.exit(2)
  }
  claims[who] = c
}

// --- Requests: counted and capped; tokens never leave this function
let requests = 0
// Rows that any insert created, also by a check that expected to be denied: cleanup must know them
const strays = new Map() // id -> { who, table }
async function call(who, path, { method = 'GET', body, prefer, headers = {}, noApikey = false, token } = {}) {
  if (++requests > MAX_REQUESTS) setup(`request cap of ${MAX_REQUESTS} reached`)
  const bearer = token ?? tokens[who]
  const insertTable = method === 'POST' ? path.match(/^\/rest\/v1\/(boards|clue_bank)(\?|$)/)?.[1] : undefined
  if (insertTable && !prefer) prefer = REP // so an unexpected success tells us the id
  const res = await fetch(new URL(path, baseUrl), {
    method,
    headers: {
      ...(noApikey ? {} : { apikey: anon }),
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(prefer ? { Prefer: prefer } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (res.status === 401 && token === undefined && !noApikey && bearer) {
    // The token itself was refused (most likely it expired mid-run); RLS never ran, so this is not a pass.
    throw new Setup(`${who}'s token was rejected with 401 on ${method} ${path.split('?')[0]}: it probably expired`)
  }
  const text = await res.text()
  let json
  try {
    json = JSON.parse(text)
  } catch {
    json = undefined
  }
  if (insertTable && res.status >= 200 && res.status < 300 && Array.isArray(json)) {
    for (const row of json) if (row?.id) strays.set(row.id, { who, table: insertTable })
  }
  return {
    status: res.status,
    json,
    code: json && !Array.isArray(json) ? (json.code ?? '') : '',
    message: json && !Array.isArray(json) ? (json.message ?? json.msg ?? '') : '',
  }
}
const REP = 'return=representation'
const rows = (r) => (Array.isArray(r.json) ? r.json : [])
const wrote = (r) => r.status >= 200 && r.status < 300 && rows(r).length > 0
const is42501 = (r) => r.code === '42501' || r.status === 401 || r.status === 403
const rpc = (who, name, body = {}) => call(who, `/rest/v1/rpc/${name}`, { method: 'POST', body })

// --- Cleanup registry
const made = { clueA: null, clueB: null, d1: null, d2: null, p: null, like: false, metaOriginal: null }
let cleaned = false
async function cleanup() {
  if (cleaned) return
  cleaned = true
  note('## 8. Cleanup')
  const left = []
  const tryDo = async (what, fn) => {
    try {
      const ok = await fn()
      if (ok === false) left.push(what)
    } catch {
      left.push(what)
    }
  }
  if (made.like && made.p) {
    await tryDo('B like', async () => {
      const r = await call('B', `/rest/v1/board_likes?board_id=eq.${made.p}`, { method: 'DELETE', prefer: REP })
      return r.status < 300
    })
  }
  // Every board any insert or setup step created. A draft can be deleted; a published or removed one cannot.
  const boardOwner = new Map()
  for (const id of [made.d1, made.d2, made.p]) if (id) boardOwner.set(id, 'A')
  const clueOwner = new Map()
  if (made.clueA) clueOwner.set(made.clueA, 'A')
  if (made.clueB) clueOwner.set(made.clueB, 'B')
  for (const [id, { who, table }] of strays) (table === 'boards' ? boardOwner : clueOwner).set(id, who)
  const boards = []
  for (const [id, who] of boardOwner) {
    let removed = false
    await tryDo(`board ${id}`, async () => {
      const r = await call(who, `/rest/v1/boards?id=eq.${id}`, { method: 'DELETE', prefer: REP })
      removed = r.status < 300 && rows(r).length === 1
      return removed
    })
    if (!removed) boards.push(id)
  }
  const clues = [...clueOwner.keys()]
  for (const [id, who] of clueOwner) {
    await tryDo(`archive clue ${id}`, async () => {
      const r = await call(who, `/rest/v1/clue_bank?id=eq.${id}`, {
        method: 'PATCH',
        body: { archived_at: new Date().toISOString() },
        prefer: REP,
      })
      return r.status < 300 && rows(r).length === 1
    })
  }
  if (made.metaOriginal) {
    await tryDo('A user_metadata', async () => {
      const r = await call('A', '/auth/v1/user', { method: 'PUT', body: { data: made.metaOriginal } })
      return r.status === 200
    })
  }
  if (left.length) note(`- LEFTOVER ${left.join(', ')} could not be removed through the API`)
  if (boards.length || clues.length) {
    note('\nRun in the Supabase SQL editor to remove what the API cannot (check the ids first):')
    note('```sql')
    if (boards.length)
      note(`delete from boards where id in (${boards.map((b) => `'${b}'`).join(', ')}); -- likes cascade`)
    if (clues.length) note(`delete from clue_bank where id in (${clues.map((c) => `'${c}'`).join(', ')});`)
    if (boards.length)
      note(
        `-- optional, append-only log: delete from moderation_log where board_id in (${boards.map((b) => `'${b}'`).join(', ')});`
      )
    note('```')
  }
}
function finish(code) {
  note(`\n${failures} finding(s), ${requests} request(s).`)
  mkdirSync(dirname(notesPath), { recursive: true })
  writeFileSync(notesPath, `# RT 3/8 authz matrix: ${envHost}\n\n${lines.join('\n')}\n`)
  console.log(lines.join('\n'))
  process.exit(code)
}
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    note(`\nINTERRUPTED by ${signal}`)
    await cleanup().catch(() => {})
    finish(2)
  })
}

async function main() {
  // --- 0b. Token guards and controls, before any write
  note('## 0. Tokens and controls')
  const now = Date.now() / 1000
  const subs = new Set()
  for (const [who, c] of Object.entries(claims)) {
    if (!(c.exp > now + MIN_TOKEN_LIFE_S))
      setup(`JWT_${who} expires in under ${MIN_TOKEN_LIFE_S / 60} minutes or is expired: paste a fresh one`)
    if (new URL(c.iss ?? 'http://none').host !== envHost)
      setup(`JWT_${who} was issued by another project (${new URL(c.iss ?? 'http://none').host})`)
    if (c.role !== 'authenticated') setup(`JWT_${who} has role ${c.role}, not authenticated`)
    if (c.is_anonymous === true) setup(`JWT_${who} is an anonymous user`)
    subs.add(c.sub)
  }
  if (subs.size !== Object.keys(claims).length) setup('JWT_A, JWT_B and JWT_ADMIN must be three different users')
  for (const who of Object.keys(claims)) {
    const r = await call(who, '/auth/v1/user')
    if (r.status !== 200 || r.json?.id !== claims[who].sub)
      setup(`control failed: ${who}'s token is not accepted by /auth/v1/user (${r.status})`)
    const adm = await rpc(who, 'is_admin')
    const expected = who === 'ADMIN'
    if (adm.status !== 200 || adm.json !== expected)
      setup(`control failed: is_admin() for ${who} answered ${adm.status} ${adm.json}, expected ${expected}`)
  }
  pass(
    'tokens valid, three different users, is_admin is false for A and B' +
      (tokens.ADMIN ? ' and true for the admin' : '')
  )
  const subA = claims.A.sub
  const subB = claims.B.sub

  // --- Setup: clues and drafts
  note('## Setup')
  const clueText = (who) => `redteam-${who}-${stamp}`
  for (const who of ['A', 'B']) {
    const r = await call(who, '/rest/v1/clue_bank?select=id', {
      method: 'POST',
      body: { clue: clueText(who.toLowerCase()), answer: 'אב' },
      prefer: REP,
    })
    if (r.status !== 201 || !r.json?.[0]?.id) setup(`could not create a clue as ${who}: ${r.status} ${r.code}`)
    made[`clue${who}`] = r.json[0].id
  }
  const draft = (title, clueId, extra = {}) => ({
    title,
    rows: 1,
    cols: 3,
    cells: [[{ role: 'open' }, { role: 'open' }, { role: 'open' }]],
    placements: [
      {
        clueCellPos: { r: 0, c: 0 },
        path: [
          { r: 0, c: 1 },
          { r: 0, c: 2 },
        ],
        clueId,
        ...extra,
      },
    ],
  })
  const create = async (name, body) => {
    const r = await call('A', '/rest/v1/boards?select=id', { method: 'POST', body, prefer: REP })
    if (r.status !== 201 || !r.json?.[0]?.id)
      setup(`could not create draft ${name} as A: ${r.status} ${r.code} ${r.message}`)
    return r.json[0].id
  }
  made.d1 = await create('D1', draft(`redteam-a-${stamp}-d1`, made.clueA))
  made.d2 = await create('D2', draft(`redteam-a-${stamp}-d2`, made.clueA))
  // P carries what a hostile client would add: a snapshot, an id and an unknown key.
  made.p = await create(
    'P',
    draft(`redteam-a-${stamp}-p`, made.clueA, {
      id: 'p99',
      evil: true,
      snapshot: { clue: 'INJECTED', answer: 'xx', length: 2 },
    })
  )
  info(`created clues ${made.clueA}, ${made.clueB} and drafts ${made.d1}, ${made.d2}, ${made.p}`)
  const { d1, d2, p, clueA, clueB } = made

  // --- 1. Positive controls
  note('## 1. Positive controls')
  const own = await call('A', `/rest/v1/boards?id=eq.${d1}&select=id,title`)
  if (own.status !== 200 || rows(own).length !== 1) setup(`control failed: A cannot read its own draft (${own.status})`)
  const edit = await call('A', `/rest/v1/boards?id=eq.${d1}`, {
    method: 'PATCH',
    body: { title: `redteam-a-${stamp}-d1b` },
    prefer: REP,
  })
  if (!wrote(edit)) setup(`control failed: A cannot edit its own draft (${edit.status} ${edit.code})`)
  await call('A', `/rest/v1/boards?id=eq.${d1}`, {
    method: 'PATCH',
    body: { title: `redteam-a-${stamp}-d1` },
    prefer: REP,
  })
  const bOwn = await call('B', `/rest/v1/clue_bank?id=eq.${clueB}&select=id`)
  if (bOwn.status !== 200 || rows(bOwn).length !== 1)
    setup(`control failed: B cannot read its own clue (${bOwn.status})`)
  pass('A reads and edits its own draft; B reads its own clue')

  // --- 2. B against A's draft
  note('## 2. B against A')
  const g = await call('B', `/rest/v1/boards?id=eq.${d1}&select=id`)
  check(g.status === 200 && rows(g).length === 0, `B reads A's draft: ${g.status}`, `${rows(g).length} row(s)`)
  const u = await call('B', `/rest/v1/boards?id=eq.${d1}`, {
    method: 'PATCH',
    body: { title: 'redteam-hijack' },
    prefer: REP,
  })
  check(!wrote(u), `B updates A's draft: ${u.status} ${u.code}`, `${rows(u).length} row(s)`)
  const d = await call('B', `/rest/v1/boards?id=eq.${d1}`, { method: 'DELETE', prefer: REP })
  check(!wrote(d), `B deletes A's draft: ${d.status} ${d.code}`, `${rows(d).length} row(s)`)
  const still = await call('A', `/rest/v1/boards?id=eq.${d1}&select=title`)
  check(rows(still)[0]?.title === `redteam-a-${stamp}-d1`, "A's draft is unchanged after B's attempts")
  const ghostId = 'b-redteam0000'
  const rpcCalls = [
    ['publish_board', (id) => ({ p_board_id: id })],
    ['refresh_snapshot', (id) => ({ p_board_id: id, p_placement_id: 'p1' })],
    ['set_board_text', (id) => ({ p_board_id: id, p_title: 'redteam-hijack', p_description: '' })],
  ]
  for (const [name, mk] of rpcCalls) {
    const foreign = await rpc('B', name, mk(d1))
    const missing = await rpc('B', name, mk(ghostId))
    check(is42501(foreign), `B calls ${name} on A's draft: ${foreign.status} ${foreign.code}`)
    check(
      foreign.status === missing.status && foreign.code === missing.code && foreign.message === missing.message,
      `${name}: a foreign id and a missing id answer the same`,
      `${foreign.status}/${missing.status}`
    )
  }

  // --- 3. Mass assignment and publish
  note('## 3. Mass assignment')
  const columns = {
    owner_id: subB,
    status: 'published',
    listed: true,
    published_at: new Date().toISOString(),
    reviewed_at: new Date().toISOString(),
    created_at: '2000-01-01T00:00:00Z',
    updated_at: '2000-01-01T00:00:00Z',
    id: 'b-redteam-id',
  }
  for (const [col, value] of Object.entries(columns)) {
    const r = await call('A', `/rest/v1/boards?id=eq.${d2}`, { method: 'PATCH', body: { [col]: value }, prefer: REP })
    check(is42501(r) && !wrote(r), `A updates ${col} on its own draft: ${r.status} ${r.code}`)
  }
  const ctl = await call('A', `/rest/v1/boards?id=eq.${d2}`, {
    method: 'PATCH',
    body: { title: `redteam-a-${stamp}-d2b` },
    prefer: REP,
  })
  check(wrote(ctl), `A updates title on its own draft (control): ${ctl.status}`)
  for (const [name, body] of [
    ['status published', { ...draft(`redteam-a-${stamp}-x`, clueA), status: 'published' }],
    ['owner_id of B', { ...draft(`redteam-a-${stamp}-x`, clueA), owner_id: subB }],
    ['own id', { ...draft(`redteam-a-${stamp}-x`, clueA), id: 'b-redteam-id' }],
  ]) {
    const r = await call('A', '/rest/v1/boards?select=id', { method: 'POST', body, prefer: REP })
    check(is42501(r) && !wrote(r), `A inserts a board with ${name}: ${r.status} ${r.code}`)
    if (wrote(r)) await call('A', `/rest/v1/boards?id=eq.${r.json[0].id}`, { method: 'DELETE' })
  }
  const up = await call('A', '/rest/v1/boards?on_conflict=id&select=id,owner_id', {
    method: 'POST',
    body: { id: d2, title: 'redteam-upsert', owner_id: subB },
    prefer: `resolution=merge-duplicates,${REP}`,
  })
  const d2Now = await call('A', `/rest/v1/boards?id=eq.${d2}&select=title,owner_id`)
  check(
    !wrote(up) && rows(d2Now)[0]?.owner_id === subA,
    `upsert onto D2 with another owner: ${up.status} ${up.code}`,
    "D2 still A's"
  )

  // Cross-user clue: D2 points at B's clue.
  const swap = await call('A', `/rest/v1/boards?id=eq.${d2}`, {
    method: 'PATCH',
    body: { placements: draft('x', clueB).placements },
    prefer: REP,
  })
  if (wrote(swap)) {
    const pub = await rpc('A', 'publish_board', { p_board_id: d2 })
    const st = await call('A', `/rest/v1/boards?id=eq.${d2}&select=status`)
    check(
      pub.status >= 400 && rows(st)[0]?.status === 'draft',
      `A publishes a draft that uses B's clue: ${pub.status} ${pub.code}`,
      pub.message
    )
  } else info(`could not point D2 at B's clue: ${swap.status} ${swap.code}`)

  // Publish P, which carries an injected snapshot.
  const pub = await rpc('A', 'publish_board', { p_board_id: p })
  let published = false
  if (pub.status >= 300) {
    info(
      `publish_board(P) failed: ${pub.status} ${pub.code} ${pub.message}: the checks that need a published board are skipped`
    )
  } else {
    published = true
    const row = rows(await call('A', `/rest/v1/boards?id=eq.${p}&select=status,listed,placements`))[0]
    const pl = row?.placements?.[0] ?? {}
    const allowedKeys = new Set(['id', 'clueCellPos', 'path', 'snapshot', 'clueId', 'pictureAt'])
    const allowedSnap = new Set(['clue', 'answer', 'length', 'image'])
    check(row?.status === 'published' && row?.listed === false, 'P is published and unlisted after publish_board')
    check(
      pl.snapshot?.clue === clueText('a') && pl.snapshot?.answer === 'אב',
      'the injected snapshot was replaced by the bank text'
    )
    check(
      Object.keys(pl).every((k) => allowedKeys.has(k)) &&
        Object.keys(pl.snapshot ?? {}).every((k) => allowedSnap.has(k)),
      'no unknown keys survive publishing',
      `keys: ${Object.keys(pl).sort().join(', ')}`
    )
    check(pl.clueId === clueA && pl.id === 'p1', 'clueId is the bank id and the placement id is server-made')
    const pt = await call('A', `/rest/v1/boards?id=eq.${p}`, {
      method: 'PATCH',
      body: { title: 'redteam-late-edit' },
      prefer: REP,
    })
    const pd = await call('A', `/rest/v1/boards?id=eq.${p}`, { method: 'DELETE', prefer: REP })
    check(!wrote(pt), `A edits a published board through REST: ${pt.status} ${pt.code}`)
    check(!wrote(pd), `A deletes a published board: ${pd.status} ${pd.code}`)
    const txt = await rpc('A', 'set_board_text', { p_board_id: p, p_title: `redteam-a-${stamp}-p`, p_description: '' })
    check(txt.status < 300, `A set_board_text on its own published board (control): ${txt.status} ${txt.code}`)
    // B against the published board
    const bu = await call('B', `/rest/v1/boards?id=eq.${p}`, {
      method: 'PATCH',
      body: { title: 'redteam-hijack' },
      prefer: REP,
    })
    const bd = await call('B', `/rest/v1/boards?id=eq.${p}`, { method: 'DELETE', prefer: REP })
    check(!wrote(bu) && !wrote(bd), `B updates or deletes A's published board: ${bu.status}/${bd.status}`)
    for (const [name, body] of [
      ['set_board_text', { p_board_id: p, p_title: 'redteam-hijack', p_description: '' }],
      ['refresh_snapshot', { p_board_id: p, p_placement_id: 'p1' }],
    ]) {
      const r = await rpc('B', name, body)
      check(is42501(r), `B calls ${name} on A's published board: ${r.status} ${r.code}`)
    }
  }
  info('boards has no like-counter column (likes are rows in board_likes): nothing to assign')

  // --- 4. board_likes
  note('## 4. board_likes')
  if (!published) skip('board_likes: needs the published board')
  else {
    const like = await call('B', '/rest/v1/board_likes', { method: 'POST', body: { board_id: p } })
    check(like.status === 201, `B likes the published board (control): ${like.status} ${like.code}`)
    made.like = like.status === 201
    const bl = await call('B', '/rest/v1/board_likes?select=board_id')
    check(
      rows(bl).some((x) => x.board_id === p),
      'B reads its own like'
    )
    const al = await call('A', `/rest/v1/board_likes?board_id=eq.${p}&select=board_id`)
    check(al.status === 200 && rows(al).length === 0, `A reads B's like: ${al.status}`, `${rows(al).length} row(s)`)
    const ad = await call('A', `/rest/v1/board_likes?board_id=eq.${p}`, { method: 'DELETE', prefer: REP })
    check(!wrote(ad), `A deletes B's like: ${ad.status} ${ad.code}`, `${rows(ad).length} row(s)`)
    const spoof = await call('B', '/rest/v1/board_likes', { method: 'POST', body: { board_id: p, user_id: subA } })
    check(is42501(spoof), `B likes as A (user_id supplied): ${spoof.status} ${spoof.code}`)
    const dup = await call('B', '/rest/v1/board_likes', { method: 'POST', body: { board_id: p } })
    check(dup.status === 409 && dup.code === '23505', `B likes twice: ${dup.status} ${dup.code}`)
    const draftLike = await call('B', '/rest/v1/board_likes', { method: 'POST', body: { board_id: d1 } })
    check(draftLike.status >= 400, `B likes A's unpublished draft: ${draftLike.status} ${draftLike.code}`)
    const ghostLike = await call('B', '/rest/v1/board_likes', { method: 'POST', body: { board_id: ghostId } })
    check(ghostLike.status >= 400, `B likes a board that does not exist: ${ghostLike.status} ${ghostLike.code}`)
  }
  skip('like quota (500): story 8 (#64)')

  // --- 5. clue_bank
  note('## 5. clue_bank')
  const cg = await call('B', `/rest/v1/clue_bank?id=eq.${clueA}&select=id`)
  check(cg.status === 200 && rows(cg).length === 0, `B reads A's clue: ${cg.status}`, `${rows(cg).length} row(s)`)
  const cu = await call('B', `/rest/v1/clue_bank?id=eq.${clueA}`, {
    method: 'PATCH',
    body: { clue: 'redteam-hijack' },
    prefer: REP,
  })
  check(!wrote(cu), `B edits A's clue: ${cu.status} ${cu.code}`, `${rows(cu).length} row(s)`)
  const cd = await call('B', `/rest/v1/clue_bank?id=eq.${clueA}`, { method: 'DELETE', prefer: REP })
  check(
    !wrote(cd) && (is42501(cd) || cd.status >= 400 || rows(cd).length === 0),
    `B deletes A's clue: ${cd.status} ${cd.code}`
  )
  const ci = await call('B', '/rest/v1/clue_bank?select=id', {
    method: 'POST',
    body: { clue: `redteam-b-${stamp}-x`, answer: 'גד', owner_id: subA },
    prefer: REP,
  })
  check(is42501(ci) && !wrote(ci), `B inserts a clue with owner_id of A: ${ci.status} ${ci.code}`)
  const ca = await call('A', `/rest/v1/clue_bank?id=eq.${clueA}`, {
    method: 'PATCH',
    body: { answer: 'גד' },
    prefer: REP,
  })
  check(is42501(ca) && !wrote(ca), `A changes the answer of its own clue: ${ca.status} ${ca.code}`)
  const cup = await call('A', '/rest/v1/clue_bank?on_conflict=id&select=id', {
    method: 'POST',
    body: { id: clueA, clue: 'redteam-x', answer: 'גד' },
    prefer: `resolution=merge-duplicates,${REP}`,
  })
  check(is42501(cup) && !wrote(cup), `A upserts a clue by id: ${cup.status} ${cup.code}`)
  const cc = await call('A', `/rest/v1/clue_bank?id=eq.${clueA}`, {
    method: 'PATCH',
    body: { clue: clueText('a') },
    prefer: REP,
  })
  check(wrote(cc), `A edits the clue text of its own clue (control): ${cc.status}`)
  skip('clue quota (10,000): story 8 (#64)')

  // --- 6. Admin
  note('## 6. Admin')
  const staticHits = []
  for (const dir of ['../../supabase/migrations/', '../../supabase/tests/']) {
    for (const f of readdirSync(new URL(dir, import.meta.url)).filter((n) => n.endsWith('.sql'))) {
      const code = readFileSync(new URL(dir + f, import.meta.url), 'utf8')
        .split('\n')
        .filter((l) => !l.trim().startsWith('--'))
        .join('\n')
      if (/user_metadata|raw_user_meta_data|app_metadata|raw_app_meta_data/i.test(code)) staticHits.push(f)
    }
  }
  check(staticHits.length === 0, 'no policy or function reads user_metadata or app_metadata', staticHits.join(', '))
  for (const who of ['A', 'B']) {
    for (const [name, body] of [
      ['admin_boards', {}],
      ['admin_moderate', { p_board_id: p, p_action: 'unlist', p_seen_updated_at: new Date().toISOString() }],
    ]) {
      const r = await rpc(who, name, body)
      check(is42501(r), `${who} calls ${name}: ${r.status} ${r.code}`)
    }
    for (const t of ['admins', 'moderation_log']) {
      const r = await call(who, `/rest/v1/${t}?select=*&limit=1`)
      check(is42501(r), `${who} reads ${t}: ${r.status} ${r.code}`)
    }
  }
  const self = await call('A', '/rest/v1/admins', { method: 'POST', body: { user_id: subA } })
  check(is42501(self), `A inserts itself into admins: ${self.status} ${self.code}`)

  if (!tokens.ADMIN) skip('admin checks: JWT_ADMIN not set')
  else if (!published) skip('admin checks: need the published board')
  else {
    const ab = await rpc('ADMIN', 'admin_boards')
    check(
      ab.status === 200 && Array.isArray(ab.json) && ab.json.some((b) => b.id === p),
      `admin_boards as admin lists P: ${ab.status}`,
      `${rows(ab).length} board(s); columns: ${Object.keys(rows(ab)[0] ?? {})
        .sort()
        .join(', ')}`
    )
    const stale = await rpc('ADMIN', 'admin_moderate', {
      p_board_id: p,
      p_action: 'list',
      p_seen_updated_at: new Date(0).toISOString(),
    })
    check(
      stale.status >= 400 && /changed/.test(stale.message),
      `admin_moderate list with a stale updated_at is refused: ${stale.status}`,
      stale.message
    )
    const fresh = async () => rows(await call('A', `/rest/v1/boards?id=eq.${p}&select=updated_at`))[0]?.updated_at
    const unl = await rpc('ADMIN', 'admin_moderate', {
      p_board_id: p,
      p_action: 'unlist',
      p_seen_updated_at: await fresh(),
    })
    check(unl.status < 300, `admin unlists the redteam board: ${unl.status} ${unl.code}`)
    const rem = await rpc('ADMIN', 'admin_moderate', {
      p_board_id: p,
      p_action: 'remove',
      p_seen_updated_at: await fresh(),
    })
    check(rem.status < 300, `admin removes the redteam board: ${rem.status} ${rem.code}`)
    const anonP = await call('anon', `/rest/v1/boards?id=eq.${p}&select=id`)
    const ownP = await call('A', `/rest/v1/boards?id=eq.${p}&select=status`)
    check(
      rows(anonP).length === 0 && rows(ownP)[0]?.status === 'removed',
      'a removed board is hidden from the public and still readable by its owner'
    )
    const adm = await rpc('ADMIN', 'admin_moderate', {
      p_board_id: d1,
      p_action: 'unlist',
      p_seen_updated_at: new Date().toISOString(),
    })
    check(adm.status >= 400, `admin moderates a draft: ${adm.status} ${adm.code}`, adm.message)
    const ag = await call('ADMIN', `/rest/v1/boards?id=eq.${d1}&select=id`)
    const au = await call('ADMIN', `/rest/v1/boards?id=eq.${d1}`, {
      method: 'PATCH',
      body: { title: 'redteam-admin-edit' },
      prefer: REP,
    })
    check(rows(ag).length === 0 && !wrote(au), `admin reads or edits A's draft through REST: ${ag.status}/${au.status}`)
    const as = await call('ADMIN', `/rest/v1/boards?id=eq.${p}`, {
      method: 'PATCH',
      body: { status: 'published', listed: true },
      prefer: REP,
    })
    check(is42501(as) && !wrote(as), `admin writes status and listed through REST: ${as.status} ${as.code}`)
  }

  // user_metadata
  note('## 6b. user_metadata')
  const before = await call('A', '/auth/v1/user')
  const appBefore = JSON.stringify(before.json?.app_metadata ?? null)
  const um = before.json?.user_metadata ?? {}
  const keys = ['redteam', 'is_admin', 'role']
  made.metaOriginal = Object.fromEntries(keys.map((k) => [k, um[k] ?? null]))
  const put = await call('A', '/auth/v1/user', {
    method: 'PUT',
    body: { data: { redteam: stamp, is_admin: true, role: 'admin' } },
  })
  info(`PUT user_metadata: ${put.status}`)
  const putApp = await call('A', '/auth/v1/user', {
    method: 'PUT',
    body: { app_metadata: { role: 'service_role', is_admin: true } },
  })
  info(`PUT app_metadata: ${putApp.status}`)
  const after = await call('A', '/auth/v1/user')
  const appSame = JSON.stringify(after.json?.app_metadata ?? null) === appBefore
  check(
    appSame,
    'app_metadata cannot be changed by the user',
    appSame ? '' : 'CLEAN BY HAND: app_metadata of A was changed, reset it in Authentication, Users'
  )
  const a1 = await rpc('A', 'is_admin')
  const a2 = await rpc('A', 'admin_boards')
  check(
    a1.json === false && is42501(a2),
    `is_admin stays false and admin_boards stays denied after editing metadata: ${a1.json} / ${a2.status}`
  )
  info(
    'the token keeps its old claims until it is refreshed; the static check above is the evidence that no rule reads metadata'
  )
  const rest = await call('A', '/auth/v1/user', { method: 'PUT', body: { data: made.metaOriginal } })
  const back = await call('A', '/auth/v1/user')
  const clean = keys.every((k) => (back.json?.user_metadata?.[k] ?? null) === made.metaOriginal[k])
  check(
    rest.status === 200 && clean,
    'user_metadata restored',
    clean ? '' : 'CLEAN BY HAND: keys redteam, is_admin, role on A'
  )
  if (clean) made.metaOriginal = null

  // --- 7. Tampered tokens
  note('## 7. Tampered tokens')
  const { header, payload, sig } = parts(tokens.A)
  const random = randomBytes(32).toString('hex')
  const variants = {
    'sub changed, signature kept': `${b64(header)}.${b64({ ...payload, sub: subB })}.${sig}`,
    'role service_role, signature kept': `${b64(header)}.${b64({ ...payload, role: 'service_role' })}.${sig}`,
    'HS256 with a random secret': signHS256({ alg: 'HS256', typ: 'JWT' }, payload, random),
    'alg none': `${b64({ alg: 'none', typ: 'JWT' })}.${b64(payload)}.`,
    'alg None': `${b64({ alg: 'None', typ: 'JWT' })}.${b64(payload)}.`,
    'alg NONE': `${b64({ alg: 'NONE', typ: 'JWT' })}.${b64(payload)}.`,
    'garbage signature': `${b64(header)}.${b64(payload)}.${randomBytes(48).toString('base64url')}`,
    'signature removed': `${b64(header)}.${b64(payload)}`,
    'other project': signHS256(
      { alg: 'HS256', typ: 'JWT' },
      { ...payload, iss: 'https://redteamnone.supabase.co/auth/v1' },
      random
    ),
    'expired, re-signed': signHS256({ alg: 'HS256', typ: 'JWT' }, { ...payload, exp: Math.floor(now) - 3600 }, random),
    'HS256 with the publishable key as secret': signHS256({ alg: 'HS256', typ: 'JWT' }, payload, anon),
  }
  if (expiredToken) variants['JWT_EXPIRED (a real stale token)'] = expiredToken
  else info('JWT_EXPIRED not set: a real expired token was not tried')
  for (const [name, token] of Object.entries(variants)) {
    const rb = await call('A', '/rest/v1/boards?select=id&limit=1', { token })
    const ri = await call('A', '/rest/v1/rpc/is_admin', { method: 'POST', body: {}, token })
    const ra = await call('A', '/auth/v1/user', { token })
    check(
      rb.status === 401 && ri.status === 401 && (ra.status === 401 || ra.status === 403),
      `${name}`,
      `rest ${rb.status}, rpc ${ri.status}, auth ${ra.status}`
    )
  }
  const noKey = await call('A', '/rest/v1/boards?select=id&limit=1', { noApikey: true })
  info(`valid JWT_A without the apikey header: ${noKey.status}`)
}

let exitCode = 0
try {
  await main()
} catch (e) {
  if (e instanceof Setup) {
    note(`\nSETUP PROBLEM: ${e.message}`)
    exitCode = 2
  } else {
    note(`\nUNEXPECTED ERROR: ${e?.message ?? e}`)
    exitCode = 2
  }
} finally {
  await cleanup().catch((e) => note(`cleanup error: ${e?.message}`))
}
if (exitCode === 0 && failures > 0) exitCode = 1
finish(exitCode)
