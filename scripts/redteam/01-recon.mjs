// Red-team recon, read-only (GET and HEAD only): node scripts/redteam/01-recon.mjs <site-url>
// Environment: VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY. Optional: NOTES (path of the notes file).
// Run scripts/check-deploy.mjs separately for the deploy check. Exit code 1 means a finding.
// Notes hold no secret values: only names, lengths and short context.

import { readFileSync, writeFileSync } from 'node:fs'

const site = new URL(process.argv[2] ?? '')
const supabaseUrl = process.env.VITE_SUPABASE_URL ?? ''
const anon = process.env.VITE_SUPABASE_ANON_KEY ?? ''
if (!supabaseUrl || !anon) throw new Error('VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY is empty')
const notesPath = process.env.NOTES ?? 'rt1-recon.md'

const lines = []
let failures = 0
const note = (text) => lines.push(text)
const pass = (text) => note(`- PASS ${text}`)
const fail = (text) => {
  failures++
  note(`- FAIL ${text}`)
}
const get = (path, init) => fetch(new URL(path, site), { redirect: 'manual', ...init })

// --- Expected headers, read from public/_headers (the /* block).
const headersFile = readFileSync(new URL('../../public/_headers', import.meta.url), 'utf8')
const expected = {}
let inBlock = false
for (const line of headersFile.split('\n')) {
  if (/^\S/.test(line) && !line.startsWith('#')) inBlock = line.trim() === '/*'
  const m = inBlock ? line.match(/^\s+([A-Za-z-]+):\s*(.+)$/) : null
  if (m) expected[m[1].toLowerCase()] = m[2].trim()
}

const home = await get('/')
const homeHtml = await home.text()
const scripts = [...homeHtml.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1])
const asset = scripts.find((s) => s.startsWith('/assets/'))

// --- 1. Headers
note('## Headers vs public/_headers')
for (const path of ['/', asset, '/redteam-unknown-path', '/author'].filter(Boolean)) {
  const res = await get(path, { method: 'HEAD' })
  const bad = []
  for (const [name, value] of Object.entries(expected)) if (res.headers.get(name) !== value) bad.push(`${name} differs`)
  if (res.headers.has('set-cookie')) bad.push('set-cookie present')
  if (path === asset && res.headers.get('cache-control') !== 'public, max-age=0, must-revalidate')
    bad.push('cache-control differs')
  bad.length ? fail(`${path}: ${bad.join(', ')}`) : pass(`${path}: headers exact`)
}

// --- 2. Sensitive paths must be the SPA fallback
note('## Sensitive paths')
const paths = [
  '/.env',
  '/.git/HEAD',
  '/supabase/migrations/0000_base_schema.sql',
  '/docs/',
  '/wrangler.jsonc',
  '/node_modules/',
  '/package.json',
  '/index.js.map',
  ...(asset ? [`${asset}.map`] : []),
]
for (const path of paths) {
  const res = await get(path)
  const body = await res.text()
  const type = res.headers.get('content-type') ?? ''
  if (body === homeHtml && /text\/html/.test(type)) pass(`${path}: SPA fallback`)
  else fail(`${path}: ${res.status} ${type} ${body.length} bytes, not the fallback`)
}

// --- 3. Bundle grep (main script plus chunks it names)
note('## Bundle')
const seen = new Map()
const queue = [...scripts]
while (queue.length > 0) {
  const path = queue.shift()
  if (seen.has(path) || !path.startsWith('/assets/')) continue
  const res = await get(path)
  const text = await res.text()
  seen.set(path, text)
  for (const m of text.matchAll(/["'`]\.?\/?([\w.-]+\.js)["'`]/g)) queue.push(`/assets/${m[1]}`)
}
// Dropped queue entries that 404 to the SPA fallback are not scripts.
let unfetched = 0
for (const [path, text] of seen)
  if (text === homeHtml) {
    seen.delete(path)
    unfetched++
  }
note(`Scanned ${seen.size} script files; ${unfetched} named .js strings were not files (SPA fallback).`)

const anonRole = (() => {
  try {
    return JSON.parse(Buffer.from(anon.split('.')[1], 'base64url').toString()).role
  } catch {
    return 'unknown'
  }
})()
// localhost and 127.0.0.1 appear in react-router and supabase-js, so they are not searched; a key-shaped sb_secret_ is.
const needles = ['service_role', 'sourceMappingURL']
const findings = []
for (const [path, text] of seen) {
  for (const needle of needles) {
    const i = text.indexOf(needle)
    if (i >= 0) findings.push(`${path}: "${needle}" at ${i}`)
  }
  for (const m of text.matchAll(/sb_secret_[\w-]{10,}/g))
    findings.push(`${path}: a key-shaped sb_secret_ value (${m[0].length} chars)`)
  for (const m of text.matchAll(/eyJ[\w-]{10,}\.([\w-]{10,})\.[\w-]{10,}/g)) {
    let role = 'unparsed'
    try {
      role = JSON.parse(Buffer.from(m[1], 'base64url').toString()).role ?? 'none'
    } catch {
      // not a JWT
    }
    if (m[0] !== anon)
      findings.push(`${path}: JWT with role ${role} that is not the configured anon key (a second key is a finding)`)
    else if (role !== 'anon') findings.push(`${path}: the anon key has role ${anonRole}`)
  }
}
findings.length ? findings.forEach((f) => fail(f)) : pass('no secret marker, extra JWT or map reference')

// --- 4. workers.dev
note('## workers.dev')
note(
  `- INFO host ${site.host}. Preview URLs are off in wrangler.jsonc; not verified at the edge (dashboard: Workers & Pages, crosswords, Settings, Domains & Routes).`
)

// --- 5. PostgREST OpenAPI against grants-check.sql
note('## Supabase REST surface')
const grants = readFileSync(new URL('../../supabase/tests/grants-check.sql', import.meta.url), 'utf8')
const anonTables = new Set([...grants.matchAll(/\('(?:table|column)',\s*'(\w+)',\s*'anon'/g)].map((m) => m[1]))
const anonFunctions = new Set([...grants.matchAll(/\('function',\s*'(\w+)\([^']*\)',\s*'anon'/g)].map((m) => m[1]))
// The OpenAPI document needs a secret key (anon gets 401), which this script must never hold. So probe
// candidate tables as anon: limit=0 returns no rows. Expected: only the anon tables answer 200.
const open = await fetch(new URL('/rest/v1/', supabaseUrl), { headers: { apikey: anon } })
note(`- INFO OpenAPI as anon answers ${open.status} (secret key required): not enumerable from here.`)
const candidates = [
  ...anonTables,
  'clue_bank',
  'board_likes',
  'profiles',
  'moderators',
  'admins',
  'users',
  'boards_public',
]
for (const table of new Set(candidates)) {
  const r = await fetch(new URL(`/rest/v1/${table}?limit=0`, supabaseUrl), {
    headers: { apikey: anon },
  })
  const code = (await r.json().catch(() => ({}))).code ?? ''
  const allowed = anonTables.has(table)
  const readable = r.status === 200
  note(`- INFO ${table}: ${r.status} ${code}`)
  if (readable && !allowed) fail(`${table} is readable as anon but not in grants-check.sql`)
}
note(`Anon functions in grants-check.sql: ${[...anonFunctions].join(', ')} (RPCs are not probed: a call may write).`)

note(`\n${failures} finding(s).`)
writeFileSync(notesPath, `# RT 1/8 recon: ${site.origin}\n\n${lines.join('\n')}\n`)
console.log(lines.join('\n'))
process.exit(failures > 0 ? 1 : 0)
