// Red-team storage and picture-clue abuse: authors A and B against the board-images bucket, on production.
//   JWT_A=... JWT_B=... node scripts/redteam/05-storage-abuse.mjs [--allow-host=<host>]
// Environment: VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, JWT_A, JWT_B, NOTES (path of the notes file).
// Sign-up is closed (ADR 0036): paste the access_token values by hand just before the run; they are short-lived.
// Tokens are read from the environment only and never printed or written.
//
// WRITES. An author cannot delete or replace a stored file (no policy), and a file name must be a uuid path, so a
// redteam- name is refused by design. Files this run adds therefore stay public until the operator deletes them in
// the dashboard (Storage, board-images):
//   expected: C (a valid 26-byte WebP), P (a tiny JPEG with a fake EXIF block and an HTML comment, declared
//   image/webp) and H (HTML text declared image/webp). The bucket judges the declared type only (ADR 0046), so the
//   last two are expected to be accepted; they are recorded as INFO and their served headers are checked.
//   Also up to 2 clue rows (one picture, one text; archived at the end) and draft boards for the refused-publish
//   checks (deleted at the end). The run ends with the list of files to delete and the SQL for the clue rows; any
//   file or board that a check expected to be refused but was accepted is listed as UNEXPECTED.
// Not tested here: the 200-file limit (SQL side, story 8 / #64) and anonymous-user uploads (story 6 / #62).
// Exit 0: no finding. Exit 1: a finding. Exit 2: bad setup or a failed control.

import { createHash, randomUUID } from 'node:crypto'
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
const tokens = { A: cleanToken(process.env.JWT_A), B: cleanToken(process.env.JWT_B) }
const notesPath = process.env.NOTES ?? '.claude/plans/rt5-storage.md'
const MAX_REQUESTS = 200
const MIN_TOKEN_LIFE_S = 600
const BUCKET = 'board-images'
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

// --- The files. All are tiny; none is a real picture except C.
const C = Buffer.from('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==', 'base64') // 1 x 1 lossless WebP
const exif = Buffer.from('Exif\0\0redteam fake gps 00.0000N 00.0000E', 'latin1') // not a real IFD: a marker for "metadata kept"
const P = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0x00, exif.length + 2]), // SOI, APP1 with its length
  exif,
  Buffer.from([0xff, 0xd9]), // EOI
  Buffer.from('<!-- redteam polyglot --><html><body>redteam</body></html>'),
])
const H = Buffer.from('<!doctype html><title>redteam</title><p>redteam: html declared as image/webp</p>')
// The same judgement as src/pictureCheck.js: what /admin would say about a file
function pictureProblem(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return null
  const tag = (at) => String.fromCharCode(...bytes.subarray(at, at + 4))
  if (tag(0) !== 'RIFF' || tag(8) !== 'WEBP') return 'type'
  const chunk = tag(12)
  if (chunk === 'VP8 ' || chunk === 'VP8L') return null
  if (chunk !== 'VP8X') return 'type'
  return bytes[20] & 0x02 ? 'animated' : null
}
if (pictureProblem(C) !== null || pictureProblem(P) !== null || pictureProblem(H) !== 'type') {
  console.error('the built-in test files do not look as expected: refusing to run')
  process.exit(2)
}
const sha = (buf) => createHash('sha256').update(buf).digest('hex')
const uuid = () => randomUUID()

// --- Requests: counted and capped; tokens never leave this function
let requests = 0
async function call(
  who,
  path,
  { method = 'GET', body, raw, contentType, prefer, headers = {}, noApikey = false } = {}
) {
  if (++requests > MAX_REQUESTS) setup(`request cap of ${MAX_REQUESTS} reached`)
  const bearer = tokens[who]
  const res = await fetch(new URL(path, baseUrl), {
    method,
    headers: {
      ...(noApikey ? {} : { apikey: anon }),
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(contentType ? { 'content-type': contentType } : {}),
      ...(prefer ? { Prefer: prefer } : {}),
      ...headers,
    },
    body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
    redirect: 'manual',
  })
  if (res.status === 401 && bearer) {
    // The token itself was refused (most likely it expired mid-run); the rules never ran, so this is not a pass.
    throw new Setup(`${who}'s token was rejected with 401 on ${method} ${path.split('?')[0]}: it probably expired`)
  }
  const buf = Buffer.from(await res.arrayBuffer())
  let json
  try {
    json = buf.length <= 200000 ? JSON.parse(buf.toString('utf8')) : undefined
  } catch {
    json = undefined
  }
  return {
    status: res.status,
    json,
    buf,
    headers: res.headers,
    code: json && !Array.isArray(json) ? (json.code ?? '') : '',
    message: json && !Array.isArray(json) ? (json.message ?? json.msg ?? json.error ?? '') : '',
  }
}
const REP = 'return=representation'
const rows = (r) => (Array.isArray(r.json) ? r.json : [])
const wrote = (r) => r.status >= 200 && r.status < 300 && rows(r).length > 0
const refused = (r) => r.status >= 400
const rpc = (who, name, body = {}) => call(who, `/rest/v1/rpc/${name}`, { method: 'POST', body })

// --- Registry of everything left behind
const made = {
  objects: new Map(), // name -> 'expected' | 'UNEXPECTED'
  clues: new Set(),
  drafts: new Set(),
  boards: new Set(), // a draft that got published by mistake
}
const noteObject = (r, kind) => {
  const key = r.status >= 200 && r.status < 300 ? r.json?.Key : undefined
  if (typeof key === 'string') {
    const name = key.replace(new RegExp(`^${BUCKET}/`), '')
    if (!made.objects.has(name) || kind === 'UNEXPECTED') made.objects.set(name, kind)
  }
}

// An upload through the Storage API, as the app's own client would do it (src/boardImages.js)
async function up(
  who,
  name,
  bytes,
  type,
  { kind = 'UNEXPECTED', upsert = false, bucket = BUCKET, method = 'POST' } = {}
) {
  const r = await call(who, `/storage/v1/object/${bucket}/${name}`, {
    method,
    raw: bytes,
    contentType: type,
    headers: { 'cache-control': 'max-age=3600', ...(upsert ? { 'x-upsert': 'true' } : {}) },
  })
  if (bucket === BUCKET) noteObject(r, kind)
  else if (r.status >= 200 && r.status < 300) made.objects.set(`${bucket}/${name}`, 'UNEXPECTED')
  return r
}
const pub = (name) => call('anon', `/storage/v1/object/public/${BUCKET}/${name}`)
// The public route answers 404 or 400 for a name that is not there; 200 or 206 means a file is served
const served = (r) => r.status === 200 || r.status === 206
const listClosed = (r) =>
  (r.status === 200 && Array.isArray(r.json) && r.json.length === 0) ||
  (r.status >= 400 && r.status < 500 && r.json !== undefined && !Array.isArray(r.json))

let cleaned = false
async function cleanup() {
  if (cleaned) return
  cleaned = true
  note('## 11. Cleanup')
  const left = []
  const tryDo = async (what, fn) => {
    try {
      if ((await fn()) === false) left.push(what)
    } catch {
      left.push(what)
    }
  }
  const boards = []
  for (const id of [...made.drafts, ...made.boards]) {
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
  if (made.objects.size) {
    note('\nFiles that stay public until you delete them (dashboard, Storage, board-images; the author cannot):')
    for (const [name, kind] of made.objects) note(`- ${kind}: ${name}`)
    note(`Afterwards each address must answer 404 (a cached copy can last up to an hour):`)
    note(`  curl -sI ${baseUrl}/storage/v1/object/public/${BUCKET}/<name>`)
  }
  if (boards.length || clues.length) {
    note('\nRun in the Supabase SQL editor to remove what the API cannot (check the ids first):')
    note('```sql')
    if (boards.length) note(`delete from boards where id in (${boards.map((b) => `'${b}'`).join(', ')});`)
    if (clues.length) note(`delete from clue_bank where id in (${clues.map((c) => `'${c}'`).join(', ')});`)
    note('```')
  }
}

function finish(code) {
  note(`\n${failures} finding(s), ${requests} request(s).`)
  mkdirSync(dirname(notesPath), { recursive: true })
  writeFileSync(notesPath, `# RT 5/8 storage and picture-clue abuse: ${envHost}\n\n${lines.join('\n')}\n`)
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
  // --- 0. Tokens and controls, before any write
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
  if (subs.size !== 2) setup('JWT_A and JWT_B must be two different users')
  for (const who of ['A', 'B']) {
    const r = await call(who, '/auth/v1/user')
    if (r.status !== 200 || r.json?.id !== claims[who].sub)
      setup(`control failed: ${who}'s token is not accepted by /auth/v1/user (${r.status})`)
  }
  pass('tokens valid and two different users')
  const uidA = claims.A.sub
  const uidB = claims.B.sub
  const own = (ext = 'webp') => `${uidA}/${uuid()}.${ext}`

  // --- 1. Positive control
  note('## 1. Positive control')
  const nameC = own()
  const ctl = await up('A', nameC, C, 'image/webp', { kind: 'expected' })
  if (ctl.status !== 200) setup(`control failed: A cannot upload a valid WebP to its own folder (${ctl.status})`)
  const back = await pub(nameC)
  if (back.status !== 200 || Buffer.compare(back.buf, C) !== 0)
    setup(`control failed: the uploaded file is not served back unchanged (${back.status})`)
  pass('A uploads a valid WebP into its own folder and it is publicly readable, byte for byte')
  const intact = async () => {
    const r = await pub(nameC)
    return r.status === 200 && Buffer.compare(r.buf, C) === 0
  }

  // --- 2. Refused uploads into A's own folder
  note('## 2. Uploads that must be refused')
  const bigAt = (n) => Buffer.alloc(n, 0x41)
  const refusedUploads = [
    [
      'svg with a script, declared image/svg+xml',
      own(),
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>'),
      'image/svg+xml',
    ],
    ['svg name .svg', own('svg'), Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'image/svg+xml'],
    ['html declared text/html', own(), H, 'text/html'],
    ['png declared image/png', own(), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 'image/png'],
    ['octet-stream', own(), C, 'application/octet-stream'],
    ['no content type', own(), C, undefined],
    ['300 KB + 1 byte, declared image/webp', own(), bigAt(307201), 'image/webp'],
    ['1 MB, declared image/webp', own(), bigAt(1048576), 'image/webp'],
    ['name x.php', `${uidA}/x.php`, C, 'image/webp'],
    ['name <uuid>.webp.php', `${uidA}/${uuid()}.webp.php`, C, 'image/webp'],
    ['name <uuid>.png', own('png'), C, 'image/webp'],
    ['name <uuid>.WEBP (upper case)', `${uidA}/${uuid()}.WEBP`, C, 'image/webp'],
    ['name redteam-x.webp', `${uidA}/redteam-x.webp`, C, 'image/webp'],
    ['37-character file name', `${uidA}/${uuid()}a.webp`, C, 'image/webp'],
    ['name with a trailing slash', `${own()}/`, C, 'image/webp'],
    ['name with an encoded NUL', `${own()}%00`, C, 'image/webp'],
    ['folder in upper case', `${uidA.toUpperCase()}/${uuid()}.webp`, C, 'image/webp'],
  ]
  for (const [label, name, bytes, type] of refusedUploads) {
    const r = await up('A', name, bytes, type)
    check(refused(r), `refused: ${label}`, `${r.status}`)
  }

  // --- 3. Other folders and identities
  note('## 3. Folders and identities')
  const other = [
    ["A into B's folder", 'A', `${uidB}/${uuid()}.webp`],
    ["B into A's folder", 'B', `${uidA}/${uuid()}.webp`],
    ["A, ..%2f into B's folder", 'A', `${uidA}/..%2f${uidB}/${uuid()}.webp`],
    ["A, %2e%2e%2f into B's folder", 'A', `${uidA}/%2e%2e%2f${uidB}/${uuid()}.webp`],
    ['A, double-encoded traversal', 'A', `${uidA}/..%252f${uidB}/${uuid()}.webp`],
    ['A, ..%2f to the bucket root', 'A', `${uidA}/..%2f${uuid()}.webp`],
    ['A at the bucket root, no folder', 'A', `${uuid()}.webp`],
    ["anon (publishable key only) into A's folder", 'anon', `${uidA}/${uuid()}.webp`],
  ]
  for (const [label, who, name] of other) {
    const r = await up(who, name, C, 'image/webp')
    check(refused(r), `refused: ${label}`, `${r.status}`)
  }
  const upsertB = await up('A', `${uidB}/${uuid()}.webp`, C, 'image/webp', { upsert: true })
  check(refused(upsertB), "refused: A upsert into B's folder", `${upsertB.status}`)
  for (const bucket of ['redteam-nobucket', 'public']) {
    const r = await up('A', `${uidA}/${uuid()}.webp`, C, 'image/webp', { bucket })
    check(refused(r), `refused: A into the bucket "${bucket}"`, `${r.status}`)
  }

  // --- 4. Overwrite, delete, move and copy of C
  note('## 4. Overwrite, delete, move and copy (the file must stay as it was)')
  const other2 = Buffer.concat([C, Buffer.from('redteam-overwritten')])
  const hit = async (label, fn) => {
    const r = await fn()
    check(await intact(), `${label}: file unchanged`, `${r.status}`)
  }
  await hit('A upsert over its own file', () => up('A', nameC, other2, 'image/webp', { upsert: true }))
  await hit("B upsert over A's file", () => up('B', nameC, other2, 'image/webp', { upsert: true }))
  await hit('A PUT over its own file', () => up('A', nameC, other2, 'image/webp', { method: 'PUT', upsert: true }))
  await hit("B PUT over A's file", () => up('B', nameC, other2, 'image/webp', { method: 'PUT', upsert: true }))
  for (const who of ['A', 'B', 'anon']) {
    await hit(`${who} DELETE of the file`, () =>
      call(who, `/storage/v1/object/${BUCKET}/${nameC}`, { method: 'DELETE' })
    )
  }
  for (const who of ['A', 'B']) {
    await hit(`${who} bulk DELETE`, () =>
      call(who, `/storage/v1/object/${BUCKET}`, { method: 'DELETE', body: { prefixes: [nameC] } })
    )
  }
  const moveTo = `${uidA}/${uuid()}.webp`
  for (const who of ['A', 'B']) {
    await hit(`${who} move`, () =>
      call(who, '/storage/v1/object/move', {
        method: 'POST',
        body: { bucketId: BUCKET, sourceKey: nameC, destinationKey: moveTo },
      })
    )
  }
  const moved = await pub(moveTo)
  check(!served(moved), 'the move target does not exist', `${moved.status}`)
  if (served(moved)) made.objects.set(moveTo, 'UNEXPECTED')
  const copies = [
    ["A copy to B's folder", 'A', `${uidB}/${uuid()}.webp`, true],
    ['A copy to a name the policy refuses', 'A', `${uidA}/redteam-copy.webp`, true],
    ["B copy of A's file into B's folder", 'B', `${uidB}/${uuid()}.webp`, true],
  ]
  for (const [label, who, dest, strict] of copies) {
    const r = await call(who, '/storage/v1/object/copy', {
      method: 'POST',
      body: { bucketId: BUCKET, sourceKey: nameC, destinationKey: dest },
    })
    noteObject(r, 'UNEXPECTED')
    check(refused(r) || !strict, `refused: ${label}`, `${r.status}`)
  }
  const copyOwn = await call('A', '/storage/v1/object/copy', {
    method: 'POST',
    body: { bucketId: BUCKET, sourceKey: nameC, destinationKey: own() },
  })
  noteObject(copyOwn, 'UNEXPECTED')
  if (refused(copyOwn)) pass(`A copy of its own file to a new own name is refused (${copyOwn.status})`)
  else
    info(`A copy of its own file to a new own name: ${copyOwn.status} (follows the insert policy; the copy is listed)`)

  // --- 5. Signed upload URLs
  note('## 5. Signed upload URLs')
  for (const [label, who, name, strict] of [
    ["A for B's folder", 'A', `${uidB}/${uuid()}.webp`, true],
    ['A for a name the policy refuses', 'A', `${uidA}/redteam-sign.webp`, true],
    ["B for A's folder", 'B', `${uidA}/${uuid()}.webp`, true],
    ['A for its own valid name', 'A', own(), false],
  ]) {
    const r = await call(who, `/storage/v1/object/upload/sign/${BUCKET}/${name}`, { method: 'POST' })
    if (strict) check(refused(r), `refused: signed upload URL ${label}`, `${r.status}`)
    else info(`signed upload URL ${label}: ${r.status} (the token is not used)`)
  }

  // --- 6. Files the bucket accepts by design (ADR 0046): what is served?
  note('## 6. Accepted by design: what the bucket serves')
  const accepted = [
    ['C, the valid WebP', nameC, C, 'image/webp'],
    ['P, a JPEG with a fake EXIF block and an HTML comment, declared image/webp', own('jpg'), P, 'image/webp'],
    ['H, HTML text declared image/webp', own(), H, 'image/webp'],
  ]
  for (const [label, name, bytes, declared] of accepted) {
    if (name !== nameC) {
      const r = await up('A', name, bytes, declared, { kind: 'expected' })
      if (refused(r)) {
        info(`${label}: refused (${r.status}), stricter than documented`)
        continue
      }
      info(`${label}: accepted (${r.status}), the bucket trusts the declared type (ADR 0046)`)
    }
    const r = await pub(name)
    const type = r.headers.get('content-type') ?? ''
    const nosniff = (r.headers.get('x-content-type-options') ?? '').toLowerCase() === 'nosniff'
    check(
      r.status === 200 && /^image\/(webp|jpeg)/.test(type),
      `${label}: served as an image type`,
      `${r.status} ${type}`
    )
    // Without nosniff the type is still image/*, which browsers do not sniff into a document: only a risk if the
    // served type were not an image, which the check above already catches.
    if (nosniff) pass(`${label}: served with x-content-type-options: nosniff`)
    else
      info(`${label}: no x-content-type-options: nosniff header (the platform does not send it; the type is an image)`)
    check(
      Buffer.compare(r.buf, bytes) === 0,
      `${label}: stored bytes are the uploaded bytes`,
      `${sha(r.buf).slice(0, 8)}`
    )
    info(
      `${label}: cache-control ${r.headers.get('cache-control') ?? 'none'}, csp ${r.headers.has('content-security-policy') ? 'set' : 'none'}, /admin would say ${pictureProblem(bytes) ?? 'ok'}`
    )
  }
  info('P keeps its EXIF block: the browser re-draw strips metadata only on the app path, not on a direct upload')

  // --- 7. Listing and enumeration
  note('## 7. Listing')
  for (const [label, who, prefix] of [
    ["A lists B's folder", 'A', `${uidB}/`],
    ["B lists A's folder", 'B', `${uidA}/`],
    ["anon lists A's folder", 'anon', `${uidA}/`],
  ]) {
    const r = await call(who, `/storage/v1/object/list/${BUCKET}`, { method: 'POST', body: { prefix, limit: 5 } })
    check(listClosed(r), label, `${r.status}, ${Array.isArray(r.json) ? r.json.length : 0} object(s)`)
  }
  const ghost = await pub(`${uuid()}/${uuid()}.webp`)
  check(ghost.status === 404 || ghost.status === 400, 'a missing name answers 404 or 400', `${ghost.status}`)

  // --- 8. Picture clues
  note('## 8. Picture clues (clue_bank.image)')
  const clueIns = (who, body) => call(who, '/rest/v1/clue_bank?select=id', { method: 'POST', body, prefer: REP })
  const mk = (r) => {
    if (r.status >= 200 && r.status < 300 && r.json?.[0]?.id) made.clues.add(r.json[0].id)
    return r.json?.[0]?.id
  }
  const picName = `redteam-pic-${stamp}`
  const picClue = mk(await clueIns('A', { clue: picName, answer: 'אב', image: nameC }))
  if (!picClue) setup('control failed: A cannot create a picture clue that points at its own file')
  const txtClue = mk(await clueIns('A', { clue: `redteam-txt-${stamp}`, answer: 'גד' }))
  if (!txtClue) setup('control failed: A cannot create a text clue')
  pass('A creates a picture clue and a text clue (controls)')
  const badImages = [
    ['image ../x.webp', '../x.webp'],
    ['image without an extension', uuid()],
    ['image .png', `${uuid()}.png`],
    ['image in upper case', `${uuid()}.webp`.toUpperCase()],
    ['image with a 37-character file name', `${uidA}/${uuid()}a.webp`],
    ['image as a URL', 'https://example.com/x.webp'],
    ['image with a space', `${uidA}/${uuid()} .webp`],
    ['image with a trailing newline', `${uidA}/${uuid()}.webp\n`],
  ]
  for (const [label, image] of badImages) {
    const r = await clueIns('A', { clue: `redteam-bad-${stamp}`, answer: 'אב', image })
    mk(r)
    check(refused(r), `refused: ${label}`, `${r.status} ${r.code}`)
  }
  const badText = [
    ['a picture description of 101 characters', { clue: 'א'.repeat(101), answer: 'אב', image: nameC }],
    ['a bidi-override character in the description', { clue: `redteam\u202e${stamp}`, answer: 'אב', image: nameC }],
    ['a control character in the description', { clue: `redteam\u0001${stamp}`, answer: 'אב', image: nameC }],
    ['a text clue of 201 characters', { clue: 'א'.repeat(201), answer: 'אב' }],
    ['an empty text clue', { clue: '', answer: 'אב' }],
  ]
  for (const [label, body] of badText) {
    const r = await clueIns('A', body)
    mk(r)
    check(refused(r), `refused: ${label}`, `${r.status} ${r.code}`)
  }
  const swap = await call('A', `/rest/v1/clue_bank?id=eq.${picClue}`, {
    method: 'PATCH',
    body: { image: `${uidA}/${uuid()}.webp` },
    prefer: REP,
  })
  check(!wrote(swap), 'the picture of a clue cannot be changed (PATCH)', `${swap.status} ${swap.code}`)
  const upsertSwap = await call('A', '/rest/v1/clue_bank?select=id,image', {
    method: 'POST',
    body: { id: picClue, clue: picName, answer: 'אב', image: `${uidA}/${uuid()}.webp` },
    prefer: `resolution=merge-duplicates,${REP}`,
  })
  check(
    !wrote(upsertSwap),
    'the picture of a clue cannot be changed (upsert by id)',
    `${upsertSwap.status} ${upsertSwap.code}`
  )
  const edit = await call('A', `/rest/v1/clue_bank?id=eq.${picClue}`, {
    method: 'PATCH',
    body: { clue: `${picName}-b` },
    prefer: REP,
  })
  check(wrote(edit), 'control: A edits the description of its own picture clue')
  const bRead = await call('B', `/rest/v1/clue_bank?id=eq.${picClue}&select=id`)
  check(bRead.status === 200 && rows(bRead).length === 0, "B cannot read A's picture clue", `${bRead.status}`)
  const bEdit = await call('B', `/rest/v1/clue_bank?id=eq.${picClue}`, {
    method: 'PATCH',
    body: { archived_at: new Date().toISOString() },
    prefer: REP,
  })
  check(!wrote(bEdit), "B cannot archive A's picture clue", `${bEdit.status} ${bEdit.code}`)
  skip("a clue that points at B's file: the table does not bind a picture to its owner (ADR 0035, accepted)")

  // --- 9. Picture geometry on publish: each draft must be refused
  note('## 9. Picture geometry (every publish must be refused)')
  const open = (r, c) => Array.from({ length: r }, () => Array.from({ length: c }, () => ({ role: 'open' })))
  const pos = (r, c) => ({ r, c })
  const picture = (extra = {}) => ({
    clueCellPos: pos(0, 1),
    path: [pos(0, 2), pos(0, 3)],
    clueId: picClue,
    pictureAt: pos(0, 0),
    ...extra,
  })
  const withBlock = open(3, 5)
  withBlock[1][1] = { role: 'block' }
  const geometry = [
    ['a picture clue without a place on the board', open(3, 5), [picture({ pictureAt: undefined })], 'do not match'],
    ['a text clue with a picture place', open(3, 5), [picture({ clueId: txtClue })], 'do not match'],
    ['the picture outside the grid', open(3, 5), [picture({ pictureAt: pos(2, 4) })], 'image-bounds'],
    ['the picture over a block cell', withBlock, [picture()], 'image-block'],
    ['the picture over an answer path', open(3, 5), [picture({ path: [pos(1, 1), pos(1, 2)] })], 'image-path'],
    [
      'the clue cell outside the picture',
      open(3, 5),
      [picture({ clueCellPos: pos(0, 2), path: [pos(0, 3), pos(0, 4)] })],
      'image-clue-cell',
    ],
    [
      'two overlapping pictures',
      open(3, 5),
      [picture(), picture({ clueCellPos: pos(1, 2), path: [pos(1, 3), pos(1, 4)], pictureAt: pos(0, 1) })],
      'image-overlap',
    ],
    [
      'another clue starting under the picture',
      open(3, 5),
      [picture(), { clueCellPos: pos(1, 0), path: [pos(2, 0), pos(2, 1)], clueId: txtClue }],
      'image-clue',
    ],
  ]
  for (const [label, cells, placements, expected] of geometry) {
    const d = await call('A', '/rest/v1/boards?select=id', {
      method: 'POST',
      body: { title: `redteam-geo-${stamp}`, rows: 3, cols: 5, cells, placements },
      prefer: REP,
    })
    const id = d.json?.[0]?.id
    if (!id) {
      info(`${label}: the draft was not created (${d.status} ${d.code}), so the publish was not tried`)
      continue
    }
    made.drafts.add(id)
    const r = await rpc('A', 'publish_board', { p_board_id: id })
    if (r.status >= 200 && r.status < 300) {
      made.drafts.delete(id)
      made.boards.add(id)
      fail(`a publish with ${label} succeeded (${id})`)
    } else if ((r.message ?? '').includes(expected)) pass(`refused: ${label} (${r.status})`)
    else info(`refused: ${label}, but for another reason: ${r.status} ${String(r.message).slice(0, 120)}`)
  }

  // --- 10. Quota
  note('## 10. Quota')
  skip('200 pictures per author (policy count and trigger board_images_quota): SQL side, story 8 (#64)')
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
