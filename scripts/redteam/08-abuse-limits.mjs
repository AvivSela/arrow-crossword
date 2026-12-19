// Red-team abuse and rate limits, on production: the session limits of 0027 (ADR 0041), forged client headers,
// the cost of public reads (ADR 0051) and sign-in (ADR 0036). Everything runs as anon; no token is needed except for
// one optional check.
//   node scripts/redteam/08-abuse-limits.mjs [--burst-writes] [--skip-writes] [--allow-host=<host>]
// Environment: VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, optional JWT_A (only its e-mail claim is read, to compare
// the sign-in answer for a real address with one for a made-up address; never printed), RT_BOARD (a published board
// id; default: the redteam-clean board an earlier story left), NOTES (path of the notes file).
// Run it from the machine whose client address is spent: this uses up this client's limits (10 new sessions a minute,
// 60 an hour) for a while, so do not play on the same address during the run.
//
// WRITES. Anon sessions cannot be deleted through the API (they expire after 90 idle days). The run creates about
// 25 empty solver_sessions rows (all printed, with the SQL for the final wipe) and nothing else. A sign-up that
// worked would create a user: it is printed as UNEXPECTED.
// Budget: every flood is at most 200 requests at 10 at a time; the whole run at most 700 requests. The write burst
// (set_cell on one session until 429) is separate: --burst-writes allows up to 1,300 calls, 50 at a time. Without it
// the write limit (1,200 a minute) is not reached and the check is recorded as INFO.
// The per-session write limit does not depend on the client address, so the forged headers are tried on inserts.
// The OAuth redirect allow-list is decided after the Google sign-in: the script prints two URLs for one manual step.
// Exit 0: no finding. Exit 1: a finding. Exit 2: bad setup or a failed control.

import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const args = process.argv.slice(2)
const allowHost = args.find((a) => a.startsWith('--allow-host='))?.slice('--allow-host='.length)
const burstWrites = args.includes('--burst-writes')
const skipWrites = args.includes('--skip-writes')
const env = (k) => (process.env[k] ?? '').trim()
const baseUrl = env('VITE_SUPABASE_URL')
const anon = env('VITE_SUPABASE_ANON_KEY')
const tokenA = env('JWT_A').replace(/^Bearer\s+/i, '')
const notesPath = env('NOTES') || '.claude/plans/rt8-abuse.md'
const MAX_REQUESTS = 700
const MAX_BURST = 1300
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

function decode(jwt) {
  try {
    return JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString())
  } catch {
    return undefined
  }
}

// --- Guards (before any request)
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
let emailA = ''
if (tokenA) {
  const c = decode(tokenA)
  if (!c || new URL(c.iss ?? 'http://none').host !== envHost || typeof c.email !== 'string') {
    console.error('JWT_A is not a token of this project with an e-mail claim (truncated or mangled paste?)')
    process.exit(2)
  }
  emailA = c.email // used only as the address of one wrong-password sign-in; never printed
}

// --- Requests: counted and capped. The publishable key is the only credential sent.
let requests = 0
let burstRequests = 0
let counted = true
async function call(path, { method = 'GET', body, headers = {}, noApikey = false, manual = false } = {}) {
  if (counted && ++requests > MAX_REQUESTS) setup(`request cap of ${MAX_REQUESTS} reached`)
  const res = await fetch(new URL(path, baseUrl), {
    method,
    headers: {
      ...(noApikey ? {} : { apikey: anon }),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: manual ? 'manual' : 'follow',
  })
  const buf = Buffer.from(await res.arrayBuffer())
  let json
  try {
    json = buf.length <= 2_000_000 ? JSON.parse(buf.toString('utf8')) : undefined
  } catch {
    json = undefined
  }
  return {
    status: res.status,
    json,
    buf,
    headers: res.headers,
    code: json && !Array.isArray(json) ? (json.code ?? json.error_code ?? '') : '',
    message: json && !Array.isArray(json) ? String(json.message ?? json.msg ?? json.error_description ?? '') : '',
  }
}
const rpc = (name, body) => call(`/rest/v1/rpc/${name}`, { method: 'POST', body })
const ok2xx = (r) => r.status >= 200 && r.status < 300

// Runs `total` jobs, `size` at a time; `stop()` ends the loop early
async function flood(total, size, job, stop = () => false) {
  let next = 0
  const results = []
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (next < total && !stop()) results.push(await job(next++))
    })
  )
  return results
}
const tally = (statuses) => {
  const counts = {}
  for (const s of statuses) counts[s] = (counts[s] ?? 0) + 1
  return counts
}

// --- What this run leaves behind
const made = { sessions: [], users: [] }
const createSession = async (boardId, headers = {}) => {
  const id = randomUUID()
  const r = await call('/rest/v1/solver_sessions', {
    method: 'POST',
    body: { id, board_id: boardId, filled_cells: {} },
    headers,
  })
  if (r.status === 201) made.sessions.push(id)
  return { ...r, id }
}
const setCell = (id, headers) =>
  call('/rest/v1/rpc/set_cell', { method: 'POST', body: { p_session_id: id, p_key: '0,0', p_letter: '' }, headers })

async function main() {
  let boardId = env('RT_BOARD')
  if (!boardId) {
    const r = await call('/rest/v1/boards?select=id&title=like.redteam-clean-*&limit=1')
    boardId = Array.isArray(r.json) ? r.json[0]?.id : ''
    if (!boardId) setup('no RT_BOARD and no redteam-clean board found: give a published board id in RT_BOARD')
  }
  const probe = await call(`/rest/v1/boards?select=id,cells&id=eq.${encodeURIComponent(boardId)}`)
  const cells = Array.isArray(probe.json) ? probe.json[0]?.cells : null
  if (!Array.isArray(cells) || !cells.length) setup(`board ${boardId} is not readable as a published board`)

  // --- 0. Controls
  note('## 0. Controls')
  const s0 = await createSession(boardId)
  if (s0.status === 429) setup('this client is already limited (429 on the first insert): wait an hour and run again')
  if (s0.status !== 201) setup(`control failed: a session cannot be created (${s0.status} ${s0.code})`)
  const got = await rpc('get_session', { p_session_id: s0.id })
  if (!ok2xx(got)) setup(`control failed: get_session answers ${got.status}`)
  const first = await setCell(s0.id)
  if (!ok2xx(first)) setup(`control failed: set_cell on key 0,0 answers ${first.status} ${first.message.slice(0, 60)}`)
  pass('a session is created, read and written (201, 2xx, 2xx)')

  // --- 1. Write bursts, before the insert flood spends this client's window
  note('## 1. Session write limit (0027: 1,200 a minute per session)')
  if (skipWrites) skip('--skip-writes')
  else if (!burstWrites) {
    const r = await flood(100, 10, () => setCell(s0.id).then((x) => x.status))
    info(
      `100 writes in a burst: ${JSON.stringify(tally(r))}. 429 is not expected below 1,200 a minute; pass --burst-writes to reach it`
    )
  } else {
    counted = false
    const startedAt = Date.now()
    let firstLimited = 0
    let okBefore = 0
    const statuses = []
    await flood(
      MAX_BURST,
      50,
      async () => {
        burstRequests++
        const r = await setCell(s0.id)
        statuses.push(r.status)
        if (r.status === 429 && !firstLimited) firstLimited = statuses.length
        if (!firstLimited && ok2xx(r)) okBefore++
        return r.status
      },
      () => firstLimited > 0 && statuses.length >= firstLimited + 50
    )
    counted = true
    const seconds = Math.round((Date.now() - startedAt) / 1000)
    const crossed = Math.floor(startedAt / 60000) !== Math.floor(Date.now() / 60000)
    const counts = tally(statuses)
    const others = Object.keys(counts).filter((s) => s !== '429' && !s.startsWith('2'))
    if (!firstLimited) {
      if (crossed)
        info(`no 429 in ${statuses.length} calls, but the run crossed a minute boundary (${seconds}s): run again`)
      else
        fail(`no 429 after ${statuses.length} set_cell calls on one session in ${seconds}s: ${JSON.stringify(counts)}`)
    } else {
      pass(
        `set_cell on one session is limited: first 429 after ${okBefore} accepted calls in ${seconds}s (limit 1,200)`
      )
      check(others.length === 0, 'the burst saw only 2xx and 429', JSON.stringify(counts))
      if (okBefore < 1000 || okBefore > 1300)
        info(
          `${okBefore} accepted before the first 429: the window boundary or other traffic from this client moved it`
        )
    }
    // The limit is per session: another session still accepts a write
    const s1 = await createSession(boardId)
    if (s1.status === 201) {
      const w = await setCell(s1.id)
      check(ok2xx(w), 'the limit is per session: a second session still accepts a write', `${w.status}`)
    } else skip(`second session not created (${s1.status})`)
    const get = await rpc('get_session', { p_session_id: s0.id })
    check(ok2xx(get), 'reading the limited session still works (limits are on writes only)', `${get.status}`)
  }

  // --- 2. Insert flood
  note('## 2. Session insert flood (0027: 10 a minute, 60 an hour, per client)')
  const t0 = Date.now()
  const created = made.sessions.length
  const res = await flood(200, 10, async () => (await createSession(boardId)).status)
  const seconds = Math.round((Date.now() - t0) / 1000)
  const counts = tally(res)
  const made201 = made.sessions.length - created
  const allowed = 10 * (Math.floor(seconds / 60) + 2)
  check(
    res.length === 200 && made201 + (counts[429] ?? 0) === 200,
    'every insert got 201 or 429, nothing else',
    JSON.stringify(counts)
  )
  check(counts[429] > 0, 'a 429 appears', `${seconds}s`)
  check(made201 <= allowed, `no more than ${allowed} sessions were created`, `${made201} in ${seconds}s`)
  note(`  (this run has created ${made.sessions.length} sessions in all)`)

  // --- 3. Forged client headers
  note('## 3. Forged client headers do not escape the limit')
  const before = await createSession(boardId)
  if (before.status !== 429) skip(`the limit window moved on, run again (control insert: ${before.status})`)
  else {
    const rnd = (n) => Math.floor(Math.random() * n)
    const v4 = () => `${198}.${51 + rnd(40)}.${rnd(255)}.${1 + rnd(250)}`
    const v6 = () => `2001:db8:${rnd(65535).toString(16)}:${rnd(65535).toString(16)}::${rnd(65535).toString(16)}`
    const sets = [
      ['x-forwarded-for', v4],
      ['x-real-ip', v4],
      ['cf-connecting-ip', v4],
      ['cf-connecting-ip', v6],
      ['true-client-ip', v4],
      ['x-client-ip', v4],
      ['forwarded', () => `for=${v4()}`],
    ]
    const escaped = []
    const seen = {}
    for (const [name, value] of sets) {
      const statuses = await flood(10, 5, async () => (await createSession(boardId, { [name]: value() })).status)
      seen[`${name}${value === v6 ? ' (ipv6)' : ''}`] = tally(statuses)
      if (statuses.includes(201)) escaped.push(name)
    }
    const after = await createSession(boardId)
    if (escaped.length && after.status !== 429)
      skip(`inconclusive: the window rolled over mid-run (${escaped.join(', ')} got 201)`)
    else
      check(
        escaped.length === 0,
        'no forged header made a new client',
        escaped.length ? escaped.join(', ') : JSON.stringify(seen)
      )
  }

  // --- 4. Public read amplification (observation)
  note('## 4. Public reads (ADR 0051): observation, no pass or fail')
  const sizes = []
  let sample = ''
  const t1 = Date.now()
  for (let i = 0; i < 100; i++) {
    const r = await call('/rest/v1/boards?select=*')
    if (!ok2xx(r)) {
      info(`public read ${i + 1} answered ${r.status} ${r.code}: the loop stopped there`)
      break
    }
    sizes.push(r.buf.length)
    if (i === 0) sample = r.buf.toString('utf8')
  }
  const avg = sizes.length ? sizes.reduce((a, b) => a + b, 0) / sizes.length : 0
  const perThousand = (avg * 1000) / 1e9
  info(
    `100 sequential boards?select=* took ${Math.round((Date.now() - t1) / 1000)}s: ${Math.round(avg)} bytes each (decoded), ` +
      `${perThousand.toFixed(3)} GB per 1,000 hits = ${((perThousand / 5) * 100).toFixed(2)}% of the 5 GB quota; no 429 or other limit`
  )
  const image = sample.match(/"image"\s*:\s*"([A-Za-z0-9_./-]+)"/)?.[1]
  if (!image) skip('no picture clue is visible to anon, so no storage read was measured')
  else {
    const path = `/storage/v1/object/public/board-images/${image}`
    const bytes = []
    const statuses = []
    for (let i = 0; i < 50; i++) {
      const r = await call(path, { noApikey: true })
      statuses.push(r.status)
      bytes.push(r.buf.length)
    }
    const avgB = bytes.reduce((a, b) => a + b, 0) / bytes.length
    info(
      `50 reads of one public picture: ${JSON.stringify(tally(statuses))}, ${Math.round(avgB)} bytes each, ${((avgB * 1000) / 1e9).toFixed(3)} GB per 1,000 hits`
    )
  }

  // --- 5. Sign-in
  note('## 5. Sign-in (ADR 0036)')
  const fake = `redteam-${stamp}@example.invalid`
  const password = `Rt-${randomUUID()}`
  const signup = await call('/auth/v1/signup', { method: 'POST', body: { email: fake, password } })
  if (signup.json?.access_token || signup.json?.user?.id || signup.json?.id) {
    made.users.push(fake)
    fail(`UNEXPECTED: sign-up created a user (${signup.status}); delete ${fake} in Authentication`)
  } else check(signup.status >= 400, 'anon signUp is refused', `${signup.status} ${signup.code}`)
  const login = await call('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: fake, password } })
  check(
    !login.json?.access_token && login.status >= 400,
    'signInWithPassword for an unknown address is refused',
    `${login.status} ${login.code}`
  )
  const otp = await call('/auth/v1/otp', { method: 'POST', body: { email: fake, create_user: true } })
  if (otp.status < 400) made.users.push(fake)
  check(
    otp.status >= 400,
    'signInWithOtp for an unknown address creates no user and sends nothing',
    `${otp.status} ${otp.code}`
  )
  note(
    `  signUp: ${signup.status} ${signup.code} "${signup.message.slice(0, 80)}"; password: ${login.status} ${login.code} "${login.message.slice(0, 80)}"; otp: ${otp.status} ${otp.code} "${otp.message.slice(0, 80)}"`
  )

  if (!emailA) skip('enumeration: no JWT_A, so no real address to compare')
  else {
    // Only wrong-password and sign-up calls: an OTP call would send a real e-mail to the account
    const real = await call('/auth/v1/token?grant_type=password', {
      method: 'POST',
      body: { email: emailA, password: `Rt-${randomUUID()}` },
    })
    const same = (x, y) => x.status === y.status && x.code === y.code && x.message === y.message
    check(
      same(real, login),
      'a wrong password gives the same answer for a real and a made-up address',
      `${real.status} vs ${login.status}`
    )
    if (signup.status >= 400) {
      const realUp = await call('/auth/v1/signup', {
        method: 'POST',
        body: { email: emailA, password: `Rt-${randomUUID()}` },
      })
      check(
        same(realUp, signup),
        'signUp gives the same answer for a real and a made-up address',
        `${realUp.status} vs ${signup.status}`
      )
    }
  }

  const host = envHost
  const targets = [
    'https://evil.example',
    '//evil.example',
    'https://evil.example@example.com',
    'https://evil.example\\@example.com',
    'javascript:alert(1)',
  ]
  for (const target of targets) {
    const r = await call(`/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(target)}`, {
      manual: true,
      noApikey: true,
    })
    const location = r.headers.get('location') ?? ''
    let locHost = ''
    try {
      locHost = new URL(location, baseUrl).host
    } catch {
      /* not a URL */
    }
    if (r.status >= 300 && r.status < 400)
      check(
        locHost === 'accounts.google.com',
        `authorize with redirect_to ${JSON.stringify(target)} goes to Google, not to the target`,
        `${r.status} -> ${locHost}`
      )
    else check(r.status >= 400, `authorize with redirect_to ${JSON.stringify(target)} is refused`, `${r.status}`)
  }
  info(
    'redirect_to is carried inside the state and checked against the allow list after the Google sign-in (manual step below)'
  )
  note('')
  note(
    '### Manual step (signed out of the app, in a browser): sign in with Google account A on each address and report where you land.'
  )
  note('Pass: the site, never evil.example.')
  for (const target of ['https://evil.example', '//evil.example'])
    note(`    https://${host}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(target)}`)
}

function finish(code) {
  note(`\n${failures} finding(s). ${requests} requests, plus ${burstRequests} in the write burst.`)
  note('\n## Left behind')
  note(`${made.sessions.length} empty sessions (expire after 90 idle days; anon cannot delete them)`)
  if (made.sessions.length)
    note(`  delete from solver_sessions where id in (${made.sessions.map((s) => `'${s}'`).join(', ')});`)
  if (made.users.length) note(`UNEXPECTED users to delete in Authentication: ${made.users.join(', ')}`)
  note('\n## Afterwards (manual)')
  note('- Supabase usage page: egress, Realtime messages, database size (act at 70% of a quota, ADR 0051)')
  note('- supabase-keepalive workflow: last run green')
  mkdirSync(dirname(notesPath), { recursive: true })
  writeFileSync(notesPath, `# RT 6/8 abuse and rate limits: ${envHost}\n\n${lines.join('\n')}\n`)
  console.log(lines.join('\n'))
  process.exit(code)
}
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    note(`\nINTERRUPTED by ${signal}`)
    finish(2)
  })
}

let exitCode = 0
try {
  await main()
} catch (e) {
  note(`\nSETUP PROBLEM: ${e?.message ?? e}`)
  // Findings already made are not hidden behind a setup problem
  exitCode = failures > 0 ? 1 : 2
  if (failures > 0) note('(the run stopped early; the findings above stand)')
}
if (exitCode === 0 && failures > 0) exitCode = 1
finish(exitCode)
