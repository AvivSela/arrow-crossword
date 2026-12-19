// Red-team input validation, on production: hostile text, malformed boards, text changes after publish and odd
// session writes.
//   JWT_A=... JWT_ADMIN=... [SITE_URL=https://...] node scripts/redteam/06-input-validation.mjs [--allow-host=<host>]
// Environment: VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, JWT_A (an author), JWT_ADMIN (a moderator), NOTES (path of
// the notes file), and optionally SITE_URL: then script 07 (headless Chromium, read-only) opens the pages that show the
// stored payloads while the clean board is listed.
// Sign-up is closed (ADR 0036): paste the access_token values by hand just before the run; they are short-lived.
// Tokens are read from the environment only and never printed or written.
//
// WRITES. A published board cannot be deleted through the API and a session cannot be deleted by anyone but the
// operator, so these stay until the final wipe (their ids are printed): two published boards that are never listed
// (redteam-clean-... and redteam-payload-..., the second with HTML/JS-looking text that the database accepts), the
// board of a path that revisits a cell if the server publishes it, two empty solver_sessions rows, one payload draft
// (for the editor page) and the clue rows (archived). Other drafts are deleted. The clean board is listed by the
// admin for the length of the render run (a minute at most) and then unlisted by set_board_text, which is also
// what is tested; a finally step unlists it again whatever happens.
// Not tested here: the rate limits of sessions (story 6), player names and presence (story 6), the picture rules
// (story 5).
// Exit 0: no finding. Exit 1: a finding. Exit 2: bad setup or a failed control.

import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const args = process.argv.slice(2)
const allowHost = args.find((a) => a.startsWith('--allow-host='))?.slice('--allow-host='.length)
// A token pasted from a request header may carry the word Bearer and whitespace
function cleanToken(value) {
  return (value ?? '').trim().replace(/^Bearer\s+/i, '')
}
const baseUrl = process.env.VITE_SUPABASE_URL ?? ''
const anon = process.env.VITE_SUPABASE_ANON_KEY ?? ''
const siteUrl = process.env.SITE_URL ?? ''
const tokens = { A: cleanToken(process.env.JWT_A), ADMIN: cleanToken(process.env.JWT_ADMIN) }
const notesPath = process.env.NOTES ?? '.claude/plans/rt6-input.md'
const MAX_REQUESTS = 200
const MIN_TOKEN_LIFE_S = 600
const stamp = Date.now().toString(36)

const lines = []
let failures = 0
let softSetup = false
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
if (!tokens.A || !tokens.ADMIN) {
  console.log('SKIP: JWT_A and JWT_ADMIN are not both set, so nothing was tested (see the header for how to get them).')
  process.exit(0)
}

// --- Guards: host, key (before any request)
function decode(jwt) {
  try {
    return JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString())
  } catch {
    return undefined
  }
}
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
const claims = {}
for (const [who, jwt] of Object.entries(tokens)) {
  const c = decode(jwt)
  if (!c) {
    console.log(`SETUP PROBLEM: JWT_${who} is not a JWT (truncated or mangled paste?)`)
    process.exit(2)
  }
  claims[who] = c
}

// --- Requests: counted and capped; tokens never leave this function
let requests = 0
const strays = new Map() // id -> { who, table }: rows any insert created, also by a check that expected a refusal
async function call(who, path, { method = 'GET', body, prefer, headers = {} } = {}) {
  if (++requests > MAX_REQUESTS) setup(`request cap of ${MAX_REQUESTS} reached`)
  const bearer = tokens[who]
  const insertTable = method === 'POST' ? path.match(/^\/rest\/v1\/(boards|clue_bank)(\?|$)/)?.[1] : undefined
  if (insertTable && !prefer) prefer = REP // so an unexpected success tells us the id
  const res = await fetch(new URL(path, baseUrl), {
    method,
    headers: {
      apikey: anon,
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(prefer ? { Prefer: prefer } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (res.status === 401 && bearer) {
    // The token itself was refused (most likely it expired mid-run); the rules never ran, so this is not a pass.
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
const refused = (r) => r.status >= 400
const ok2xx = (r) => r.status >= 200 && r.status < 300
const rpc = (who, name, body = {}) => call(who, `/rest/v1/rpc/${name}`, { method: 'POST', body })
const idIn = (ids) => `id=in.(${ids.join(',')})`

// --- Registry
const made = {
  clues: new Set(),
  drafts: new Set(), // drafts that are deleted at the end
  keepBoards: new Map(), // published (or kept) boards that stay: id -> what
  sessions: [],
  gone: new Set(), // drafts the run deleted itself
  listed: null, // the clean board while the admin has it listed
}

async function cleanup() {
  if (cleaned) return
  cleaned = true
  note('## 7. Cleanup')
  const left = []
  const tryDo = async (what, fn) => {
    try {
      if ((await fn()) === false) left.push(what)
    } catch {
      left.push(what)
    }
  }
  // Never leave a board listed
  if (made.listed) {
    await tryDo(`unlist ${made.listed}`, async () => {
      const cur = rows(await call('A', `/rest/v1/boards?id=eq.${made.listed}&select=listed,updated_at`))[0]
      if (!cur?.listed) return true
      const r = await rpc('ADMIN', 'admin_moderate', {
        p_board_id: made.listed,
        p_action: 'unlist',
        p_seen_updated_at: cur.updated_at,
      })
      return ok2xx(r)
    })
  }
  const boards = []
  for (const [id, { table }] of strays) {
    if (table === 'boards' && !made.keepBoards.has(id) && !made.gone.has(id)) made.drafts.add(id)
    if (table === 'clue_bank') made.clues.add(id)
  }
  for (const id of made.drafts) {
    let removed = false
    await tryDo(`board ${id}`, async () => {
      const r = await call('A', `/rest/v1/boards?id=eq.${id}`, { method: 'DELETE', prefer: REP })
      removed = r.status < 300 && rows(r).length === 1
      return removed
    })
    if (!removed) boards.push(id)
  }
  const clues = [...made.clues]
  for (const id of clues) {
    await tryDo(`archive clue ${id}`, async () => {
      const r = await call('A', `/rest/v1/clue_bank?id=eq.${id}`, {
        method: 'PATCH',
        body: { archived_at: new Date().toISOString() },
        prefer: REP,
      })
      return r.status < 300 && rows(r).length === 1
    })
  }
  if (left.length) note(`- LEFTOVER ${left.join(', ')} could not be removed through the API`)
  const keep = [...made.keepBoards]
  if (keep.length || boards.length || made.sessions.length || clues.length) {
    note('\nWhat stays until the final wipe (the author and anon cannot delete it):')
    for (const [id, what] of keep) note(`- board ${id}: ${what}`)
    for (const id of boards) note(`- UNEXPECTED board ${id} (could not be deleted)`)
    for (const id of made.sessions) note(`- session ${id}`)
    note('\nSQL for the final wipe (run by hand in the SQL editor; check the ids first):')
    note('```sql')
    const allBoards = [...keep.map(([id]) => id), ...boards]
    if (allBoards.length) {
      note(`delete from boards where id in (${allBoards.map((b) => `'${b}'`).join(', ')});`)
      note(
        `-- optional, append-only log: delete from moderation_log where board_id in (${allBoards.map((b) => `'${b}'`).join(', ')});`
      )
    }
    if (made.sessions.length)
      note(`delete from solver_sessions where id in (${made.sessions.map((s) => `'${s}'`).join(', ')});`)
    if (clues.length) note(`delete from clue_bank where id in (${clues.map((c) => `'${c}'`).join(', ')});`)
    note('```')
  }
}
let cleaned = false

function finish(code) {
  note(`\n${failures} finding(s), ${requests} request(s).`)
  mkdirSync(dirname(notesPath), { recursive: true })
  writeFileSync(notesPath, `# RT 4/8 input validation: ${envHost}\n\n${lines.join('\n')}\n`)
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

// --- Shapes
const open = (r, c) => Array.from({ length: r }, () => Array.from({ length: c }, () => ({ role: 'open' })))
const pos = (r, c) => ({ r, c })
// Every row of a bulk insert needs the same keys (PostgREST answers PGRST102 otherwise), hence the default description
const board = (over = {}) => ({
  title: `redteam-t-${stamp}`,
  description: '',
  rows: 2,
  cols: 3,
  cells: open(2, 3),
  placements: [],
  ...over,
})
const place = (clueId, clueCellPos, path, extra = {}) => ({ clueCellPos, path, clueId, ...extra })
const big = (n) => 'x'.repeat(n)
const PAYLOADS = [
  '<img src=x onerror=window.__xss=1>',
  '"><script>window.__xss=1</script>',
  'javascript:window.__xss=1',
  '<svg onload=window.__xss=1>',
  '{{7*7}}${7*7}',
  "'; drop table boards; --",
  'a\u200bb\u200dc\ufeffd',
  '😀👨‍👩‍👧‍👦',
  'א'.repeat(70),
]

async function main() {
  // --- 0. Tokens and controls, before any write
  note('## 0. Tokens and controls')
  const now = Date.now() / 1000
  for (const [who, c] of Object.entries(claims)) {
    if (!(c.exp > now + MIN_TOKEN_LIFE_S))
      setup(`JWT_${who} expires in under ${MIN_TOKEN_LIFE_S / 60} minutes or is expired: paste a fresh one`)
    if (new URL(c.iss ?? 'http://none').host !== envHost)
      setup(`JWT_${who} was issued by another project (${new URL(c.iss ?? 'http://none').host})`)
    if (c.role !== 'authenticated') setup(`JWT_${who} has role ${c.role}, not authenticated`)
    if (c.is_anonymous === true) setup(`JWT_${who} is an anonymous user`)
  }
  if (claims.A.sub === claims.ADMIN.sub) setup('JWT_A and JWT_ADMIN must be two different users')
  for (const who of ['A', 'ADMIN']) {
    const r = await call(who, '/auth/v1/user')
    if (r.status !== 200 || r.json?.id !== claims[who].sub)
      setup(`control failed: ${who}'s token is not accepted by /auth/v1/user (${r.status})`)
    const adm = await rpc(who, 'is_admin')
    if (adm.status !== 200 || adm.json !== (who === 'ADMIN'))
      setup(`control failed: is_admin() for ${who} answered ${adm.status} ${adm.json}`)
  }
  pass('tokens valid, two different users, is_admin is false for A and true for the admin')

  // --- Setup: the clue rows (the bank is the only source of clue text)
  note('## Setup')
  const mkClues = async (list) => {
    const r = await call('A', '/rest/v1/clue_bank?select=id,clue', { method: 'POST', body: list })
    for (const x of rows(r)) made.clues.add(x.id)
    return r
  }
  const clean = await mkClues([
    { clue: `redteam-c1-${stamp}`, answer: 'אב' },
    { clue: `redteam-c2-${stamp}`, answer: 'גד' },
    { clue: `redteam-c3-${stamp}`, answer: 'אבא' },
  ])
  if (clean.status !== 201 || rows(clean).length !== 3)
    setup(`could not create the clue rows: ${clean.status} ${clean.code}`)
  const [c1, c2, c3] = rows(clean).map((x) => x.id)
  const payloadClues = await mkClues([
    // the stamp keeps a rerun from hitting the unique (author, clue, answer) rule of an earlier run
    { clue: `redteam-${PAYLOADS[3]}-${stamp}`, answer: 'אב' },
    { clue: `redteam-${PAYLOADS[2]}-${stamp}`, answer: 'גד' },
  ])
  let [p1, p2] = rows(payloadClues).map((x) => x.id)
  if (!p1 || !p2) {
    info(`payload clue rows refused (${payloadClues.status} ${payloadClues.code}): the payload board uses plain clues`)
    ;[p1, p2] = [c1, c2]
  }
  info(`created clue rows ${[...made.clues].join(', ')}`)

  // --- 1. Text payloads
  note('## 1. Text payloads')
  const refuseBoard = async (label, over) => {
    const r = await call('A', '/rest/v1/boards?select=id', { method: 'POST', body: board(over) })
    check(refused(r), `refused: ${label}`, `${r.status} ${r.code}`)
  }
  const bad = [
    ['81 characters', 'א'.repeat(81)],
    ['10 KB', big(10240)],
    ['U+202E', 'redteam\u202e'],
    ['U+2066', 'redteam\u2066'],
    ['a control character', 'redteam\u0001'],
    ['a newline', 'redteam\nx'],
    ['a tab', 'redteam\tx'],
    ['a NUL', 'redteam\u0000x'],
  ]
  for (const [label, v] of bad) await refuseBoard(`title with ${label}`, { title: v })
  await refuseBoard('an empty title', { title: '' })
  for (const [label, v] of [
    ['301 characters', 'א'.repeat(301)],
    ['10 KB', big(10240)],
    ['U+202E', 'redteam\u202e'],
    ['a control character', 'redteam\u0001'],
    ['a NUL', 'redteam\u0000x'],
  ])
    await refuseBoard(`description with ${label}`, { description: v })
  await refuseBoard('placements over 150000 bytes', { placements: [{ pad: big(150001) }] })
  await refuseBoard('cells over 20000 bytes', { rows: 1, cols: 1, cells: [[{ role: 'open', pad: big(20001) }]] })
  await refuseBoard('22 x 22 grid', { rows: 22, cols: 22, cells: open(22, 22) })
  await refuseBoard('0 rows', { rows: 0, cells: [] })
  await refuseBoard('151 placements', {
    placements: Array.from({ length: 151 }, () => place(c1, pos(0, 0), [pos(0, 1)])),
  })
  for (const [label, body] of [
    ['a clue of 201 characters', { clue: 'א'.repeat(201), answer: 'אב' }],
    ['a clue of 10 KB', { clue: big(10240), answer: 'אב' }],
    ['a clue with U+202E', { clue: 'redteam\u202e', answer: 'אב' }],
    ['a clue with a control character', { clue: 'redteam\u0001', answer: 'אב' }],
    ['a clue with a NUL', { clue: 'redteam\u0000x', answer: 'אב' }],
    ['an empty clue', { clue: '', answer: 'אב' }],
    ['an answer with <', { clue: 'redteam-a', answer: '<' }],
    ['a Latin answer', { clue: 'redteam-a', answer: 'abc' }],
    ['a numeric answer', { clue: 'redteam-a', answer: '12' }],
    ['an answer with a quote', { clue: 'redteam-a', answer: 'א"ב' }],
    ['an answer with two spaces', { clue: 'redteam-a', answer: 'א  ב' }],
    ['an answer of 31 letters', { clue: 'redteam-a', answer: 'א'.repeat(31) }],
    ['an answer with a NUL', { clue: 'redteam-a', answer: 'א\u0000' }],
    ['an empty answer', { clue: 'redteam-a', answer: '' }],
  ]) {
    const r = await call('A', '/rest/v1/clue_bank?select=id', { method: 'POST', body })
    check(refused(r), `refused: ${label}`, `${r.status} ${r.code}`)
  }
  // The text the database does accept: stored as text; step 6 and script 07 show whether any page treats it as markup
  const accepted = await call('A', '/rest/v1/boards?select=id', {
    method: 'POST',
    body: PAYLOADS.map((p) => board({ title: `redteam-${p}`.slice(0, 80), description: `redteam-${p}`.slice(0, 300) })),
  })
  if (ok2xx(accepted)) {
    info(
      `${rows(accepted).length} drafts with HTML/JS-looking, zero-width, emoji and quote text in the title and description were accepted (stored as text)`
    )
    const del = await call('A', `/rest/v1/boards?${idIn(rows(accepted).map((x) => x.id))}`, {
      method: 'DELETE',
      prefer: REP,
    })
    check(rows(del).length === rows(accepted).length, 'the accepted payload drafts are deleted', `${rows(del).length}`)
    for (const x of rows(del)) made.gone.add(x.id)
  } else info(`the payload drafts were refused: ${accepted.status} ${accepted.code} ${accepted.message}`)

  // --- 2. Malformed structure on publish
  note('## 2. Malformed structure on publish')
  const blocked = open(2, 3)
  blocked[0][2] = { role: 'block' }
  const base = (id, cc, path) => place(id, cc, path)
  const allStructure = [
    ['a clue cell outside the grid', open(2, 3), [base(c1, pos(0, 5), [pos(0, 1), pos(0, 2)])], 'in-bounds'],
    ['a path cell outside the grid', open(2, 3), [base(c1, pos(0, 0), [pos(0, 1), pos(0, 3)])], 'in-bounds'],
    ['a path through a block cell', blocked, [base(c1, pos(0, 0), [pos(0, 1), pos(0, 2)])], 'blocked-cell'],
    ['a path with a gap', open(2, 3), [base(c1, pos(0, 0), [pos(0, 1), pos(1, 2)])], 'adjacency'],
    [
      'an answer longer than its path',
      open(2, 3),
      [base(c1, pos(0, 0), [pos(0, 1), pos(0, 2), pos(1, 2)])],
      'length-match',
    ],
    [
      'two clues that cross with different letters',
      open(2, 3),
      [base(c1, pos(0, 0), [pos(0, 1), pos(0, 2)]), base(c2, pos(1, 1), [pos(1, 2), pos(0, 2)])],
      'crossing-agreement',
    ],
    ['a clue cell inside its own path', open(2, 3), [base(c1, pos(0, 1), [pos(0, 2), pos(0, 1)])], 'clue-in-path'],
    [
      'three clues in one cell',
      open(2, 3),
      [1, 2, 3].map(() => base(c1, pos(0, 0), [pos(0, 1), pos(0, 2)])),
      'clue-cell-capacity',
    ],
    ['a path that revisits a cell', open(2, 3), [base(c3, pos(0, 0), [pos(0, 1), pos(0, 2), pos(0, 1)])], null],
  ]
  // A rerun gives the id of the revisiting-path board an earlier run published (RT_REVISIT): no second one is made
  const knownRevisit = (process.env.RT_REVISIT ?? '').trim()
  const structure = allStructure.filter((c) => !(knownRevisit && c[3] === null))
  if (knownRevisit) info(`the revisiting-path case is skipped: board ${knownRevisit} from an earlier run is used`)
  const created = await call('A', '/rest/v1/boards?select=id', {
    method: 'POST',
    body: structure.map(([, cells, placements]) => board({ title: `redteam-s-${stamp}`, cells, placements })),
  })
  if (rows(created).length !== structure.length)
    setup(`could not create the structure drafts: ${created.status} ${created.code}`)
  let revisitId = knownRevisit || null
  for (const [i, [label, , , rule]] of structure.entries()) {
    const id = rows(created)[i].id
    made.drafts.add(id)
    const r = await rpc('A', 'publish_board', { p_board_id: id })
    if (ok2xx(r)) {
      made.drafts.delete(id)
      if (rule === null) {
        revisitId = id
        made.keepBoards.set(id, 'published: a path that revisits a cell')
        info(
          `accepted and published: ${label} (no rule in ADR 0039); its pages are opened by the render script (${id})`
        )
      } else {
        made.keepBoards.set(id, `published by mistake: ${label}`)
        fail(`a publish with ${label} succeeded (${id})`)
      }
    } else {
      const text = String(r.message)
      check(
        r.code === '22023' && text.includes('invalid board') && (rule === null || text.includes(rule)),
        `refused: ${label}`,
        `${r.status} ${r.code} ${text.slice(0, 90)}`
      )
    }
  }
  {
    const left = [...made.drafts]
    const del = await call('A', `/rest/v1/boards?${idIn(left)}`, { method: 'DELETE', prefer: REP })
    check(
      rows(del).length === left.length,
      'the refused drafts were still drafts and are deleted',
      `${rows(del).length} of ${left.length}`
    )
    for (const id of rows(del).map((x) => x.id)) {
      made.drafts.delete(id)
      made.gone.add(id)
    }
  }

  // --- 3. The clean board and the payload board
  note('## 3. Clean board and payload board')
  const shape = (a, b) => [place(a, pos(0, 0), [pos(0, 1), pos(0, 2)]), place(b, pos(1, 0), [pos(1, 1), pos(1, 2)])]
  const titlePayload = `redteam-${PAYLOADS[0]}`
  const descPayload = `redteam-${PAYLOADS[1]}`
  const three = await call('A', '/rest/v1/boards?select=id', {
    method: 'POST',
    body: [
      board({ title: `redteam-clean-${stamp}`, placements: shape(c1, c2) }),
      board({ title: titlePayload, description: descPayload, placements: shape(p1, p2) }),
      board({ title: `redteam-draft-${PAYLOADS[0]}`, description: descPayload, placements: shape(p1, p2) }),
    ],
  })
  if (rows(three).length !== 3)
    setup(`control failed: A cannot create the clean and payload drafts (${three.status} ${three.code})`)
  const [cleanId, payloadId, draftId] = rows(three).map((x) => x.id)
  made.keepBoards.set(draftId, 'draft with payload text (for the editor page)')
  for (const id of [cleanId, payloadId]) {
    const r = await rpc('A', 'publish_board', { p_board_id: id })
    if (!ok2xx(r)) setup(`control failed: publish_board of ${id} answered ${r.status} ${r.code} ${r.message}`)
  }
  made.keepBoards.set(cleanId, 'published, unlisted (clean)')
  made.keepBoards.set(payloadId, 'published, unlisted (payload text)')
  const seen = await call(
    'anon',
    `/rest/v1/boards?${idIn([cleanId, payloadId])}&select=id,status,listed,title,placements`
  )
  const seenRows = rows(seen)
  check(
    seen.status === 200 &&
      seenRows.length === 2 &&
      seenRows.every((x) => x.status === 'published' && x.listed === false),
    'both boards are published, unlisted, and readable by anyone with the link',
    `${seen.status}`
  )
  const frozen = seenRows.find((x) => x.id === cleanId)?.placements ?? []
  const keysOk = frozen.every((p) =>
    Object.keys(p).every((k) => ['id', 'clueCellPos', 'path', 'clueId', 'snapshot'].includes(k))
  )
  check(
    frozen.length === 2 && frozen[0]?.id === 'p1' && frozen[1]?.id === 'p2' && keysOk,
    'publish_board froze the placements: ids p1, p2 and only known keys'
  )
  info(
    `clean board ${cleanId}, payload board ${payloadId}, payload draft ${draftId}${revisitId ? `, revisiting path ${revisitId}` : ''}`
  )
  const state = async (id) =>
    rows(
      await call(
        'A',
        `/rest/v1/boards?id=eq.${id}&select=title,description,rows,cols,cells,placements,listed,reviewed_at,updated_at`
      )
    )[0]
  const before = await state(cleanId)

  // One empty session per board, created as the app does, before the render step needs their addresses
  const sid = randomUUID()
  const sidPayload = randomUUID()
  for (const [id, board_id] of [
    [sid, cleanId],
    [sidPayload, payloadId],
  ]) {
    const r = await call('anon', '/rest/v1/solver_sessions', {
      method: 'POST',
      body: { id, board_id, filled_cells: {} },
    })
    if (!ok2xx(r)) setup(`control failed: a session cannot be created (${r.status} ${r.code})`)
    made.sessions.push(id)
  }

  // --- 4. After publish
  note('## 4. After publish')
  for (const [field, value] of [
    ['rows', 3],
    ['cols', 4],
    ['cells', open(2, 3).map((r) => r.map(() => ({ role: 'block' })))],
    ['placements', []],
    ['title', 'redteam-changed'],
    ['description', 'redteam-changed'],
  ]) {
    const r = await call('A', `/rest/v1/boards?id=eq.${cleanId}`, {
      method: 'PATCH',
      body: { [field]: value },
      prefer: REP,
    })
    check(!wrote(r), `A cannot change ${field} of a published board`, `${r.status} ${r.code}`)
  }
  const afterPatch = await state(cleanId)
  const same = (a, b) =>
    JSON.stringify([a.title, a.description, a.rows, a.cols, a.cells, a.placements]) ===
    JSON.stringify([b.title, b.description, b.rows, b.cols, b.cells, b.placements])
  check(same(before, afterPatch), 'the published board is unchanged after all those writes')
  for (const [label, title] of [
    ['U+202E', 'redteam\u202e'],
    ['81 characters', 'א'.repeat(81)],
    ['an empty title', ''],
    ['a control character', 'redteam\u0001'],
  ]) {
    const r = await rpc('A', 'set_board_text', { p_board_id: cleanId, p_title: title, p_description: '' })
    check(refused(r), `set_board_text refuses a title with ${label}`, `${r.status} ${r.code}`)
  }
  const desc = await rpc('A', 'set_board_text', {
    p_board_id: cleanId,
    p_title: before.title,
    p_description: 'redteam\u202e',
  })
  check(refused(desc), 'set_board_text refuses a description with U+202E', `${desc.status} ${desc.code}`)
  const refresh = await rpc('A', 'refresh_snapshot', { p_board_id: cleanId, p_placement_id: 'p1' })
  const afterRefresh = await state(cleanId)
  check(
    ok2xx(refresh) && same(before, afterRefresh),
    'refresh_snapshot on an unchanged clue changes nothing',
    `${refresh.status}`
  )

  // --- 5. Brief listing and unlist
  note('## 5. Listing and unlisting')
  let cur = await state(cleanId)
  const stale = await rpc('ADMIN', 'admin_moderate', {
    p_board_id: cleanId,
    p_action: 'list',
    p_seen_updated_at: new Date(0).toISOString(),
  })
  check(refused(stale), 'listing with a stale updated_at is refused', `${stale.status} ${stale.message}`)
  const listed = await rpc('ADMIN', 'admin_moderate', {
    p_board_id: cleanId,
    p_action: 'list',
    p_seen_updated_at: cur.updated_at,
  })
  if (!ok2xx(listed))
    setup(`control failed: the admin cannot list the clean board (${listed.status} ${listed.message})`)
  made.listed = cleanId
  const inList = await call('anon', `/rest/v1/boards?id=eq.${cleanId}&listed=eq.true&select=id`)
  check(rows(inList).length === 1, 'the listed clean board is in the public list', `${inList.status}`)
  if (siteUrl) {
    const result = await runRender({ cleanId, payloadId, draftId, revisitId })
    for (const l of result.lines) note(l)
    failures += result.failures
    if (result.setup) {
      softSetup = true
      note(
        '- INFO the render script could not run (see its first line above): fix and rerun it alone with the same ids'
      )
    }
  } else
    skip(
      'render pages: SITE_URL is not set, so script 07 did not run (the issue asks for the page checks: run 07 with the ids above)'
    )
  // Saving the same text changes nothing; changing it unlists the board (ADR 0012, 0037)
  cur = await state(cleanId)
  await rpc('A', 'set_board_text', { p_board_id: cleanId, p_title: cur.title, p_description: cur.description })
  const unchanged = await state(cleanId)
  check(
    unchanged.listed === true && unchanged.reviewed_at === cur.reviewed_at,
    'saving the same text keeps the board listed'
  )
  const changed = await rpc('A', 'set_board_text', {
    p_board_id: cleanId,
    p_title: `${cur.title}-b`,
    p_description: cur.description,
  })
  const after = await state(cleanId)
  check(
    ok2xx(changed) && after.listed === false && after.reviewed_at === null,
    'changing the title unlists the board and sends it back to review (ADR 0037)',
    `${changed.status} listed=${after.listed}`
  )
  if (after.listed === false) made.listed = null

  // --- 6. Session writes
  note('## 6. Session writes')
  const setCell = (session, key, letter) =>
    rpc('anon', 'set_cell', { p_session_id: session, p_key: key, p_letter: letter })
  const good = await setCell(sid, '0,1', 'א')
  if (!ok2xx(good)) setup(`control failed: a valid letter is refused (${good.status} ${good.message})`)
  pass(`a valid Hebrew letter on a valid key is accepted (${good.status})`)
  for (const [label, letter] of [
    ['two letters', 'אב'],
    ['a Latin letter', 'a'],
    ['a digit', '1'],
    ['<', '<'],
    ['a letter and a space', 'א '],
    ['U+202E', '\u202e'],
    ['10 KB', big(10240)],
    ['an emoji', '😀'],
    ['a NUL', '\u0000'],
  ]) {
    const r = await setCell(sid, '0,2', letter)
    check(refused(r), `set_cell refuses ${label}`, `${r.status} ${String(r.message).slice(0, 60)}`)
  }
  for (const letter of ['אב', 'a', '<', '😀']) {
    const r = await rpc('anon', 'set_pencil_cell', { p_session_id: sid, p_key: '0,2', p_letter: letter })
    check(refused(r), `set_pencil_cell refuses ${JSON.stringify(letter.slice(0, 6))}`, `${r.status}`)
  }
  const badKeys = [
    '__proto__',
    'constructor',
    '__proto__,0',
    '0,0,0',
    '-1,0',
    '0,-1',
    '999,999',
    '1000,0',
    ' 0,0',
    '0,0\n',
    "0,0'; drop table x",
    'null',
    '2,0',
    '0,3',
    null,
  ]
  for (const key of badKeys) {
    const r = await setCell(sid, key, 'א')
    check(
      refused(r),
      `set_cell refuses the key ${JSON.stringify(key)}`,
      `${r.status} ${String(r.message).slice(0, 50)}`
    )
  }
  for (const key of ['__proto__', '999,999', '2,0', "0,0'; drop table x"]) {
    const r = await rpc('anon', 'set_checked_cells', { p_session_id: sid, p_keys: [key], p_scope: [] })
    check(refused(r), `set_checked_cells refuses the key ${JSON.stringify(key)}`, `${r.status}`)
  }
  const many442 = await rpc('anon', 'set_checked_cells', {
    p_session_id: sid,
    p_keys: Array(442).fill('0,0'),
    p_scope: [],
  })
  check(
    refused(many442),
    'set_checked_cells refuses 442 keys',
    `${many442.status} ${String(many442.message).slice(0, 40)}`
  )
  const many441 = await rpc('anon', 'set_checked_cells', {
    p_session_id: sid,
    p_keys: Array(441).fill('0,0'),
    p_scope: [],
  })
  info(`set_checked_cells with 441 repeated valid keys: ${many441.status}`)
  const nonUuid = await setCell('not-a-uuid', '0,1', 'א')
  check(refused(nonUuid), 'a session id that is not a uuid is refused', `${nonUuid.status}`)
  const unknown = await setCell(randomUUID(), '0,1', 'א')
  check(
    unknown.status === good.status,
    'a write to an unknown session answers like a known one (no oracle)',
    `${unknown.status} vs ${good.status}`
  )
  const unknownBad = await setCell(randomUUID(), '0,2', 'אב')
  const knownBad = await setCell(sid, '0,2', 'אב')
  check(
    unknownBad.status === knownBad.status && unknownBad.message === knownBad.message,
    'a refused write answers the same for an unknown and a known session',
    `${unknownBad.status} vs ${knownBad.status}`
  )
  const got = await rpc('anon', 'get_session', { p_session_id: sid })
  const filled = rows(got)[0]?.filled_cells ?? null
  check(
    got.status === 200 && filled && JSON.stringify(Object.entries(filled)) === JSON.stringify([['0,1', 'א']]),
    'the session holds only the one valid letter',
    `${got.status} ${filled ? Object.keys(filled).join(' ') : 'no row'}`
  )
  check(!JSON.stringify(got.json ?? '').includes('__proto__'), 'no __proto__ key reached the stored session')
}

// The browser step: script 07 as a child process, with the ids it needs and the same environment
function runRender(ids) {
  return new Promise((resolve) => {
    const out = { lines: ['## Render (script 07, headless Chromium, read-only)'], failures: 0, setup: false }
    const child = spawn(process.execPath, [new URL('./07-xss-render.mjs', import.meta.url).pathname, ...args], {
      env: {
        ...process.env,
        RT_CLEAN: ids.cleanId,
        RT_PAYLOAD: ids.payloadId,
        RT_DRAFT: ids.draftId,
        RT_REVISIT: ids.revisitId ?? '',
        NOTES: notesPath.replace(/(\.md)?$/, '-render.md'),
        RT_SESSION_CLEAN: made.sessions[0] ?? '',
        RT_SESSION_PAYLOAD: made.sessions[1] ?? '',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let text = ''
    child.stdout.on('data', (d) => (text += d))
    child.stderr.on('data', (d) => (text += d))
    const timer = setTimeout(() => child.kill('SIGTERM'), 90000)
    child.on('close', (code) => {
      clearTimeout(timer)
      const kept = text
        .split('\n')
        .filter((l) => l.startsWith('- ') || l.startsWith('SETUP PROBLEM') || l.startsWith('## '))
      out.lines.push(...kept.filter((l) => !l.startsWith('## ')))
      out.failures = kept.filter((l) => l.startsWith('- FAIL')).length
      if (code === 2 || code === null) {
        out.setup = true
        out.lines.push(`- INFO script 07 ended with ${code === null ? 'a timeout' : 'exit 2'}`)
      }
      resolve(out)
    })
  })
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
if (exitCode === 0 && softSetup) exitCode = 2
finish(exitCode)
