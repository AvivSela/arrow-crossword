// Checks a deployed site: node scripts/check-deploy.mjs <url>
// Environment: EXPECT_SHA (the commit the served script must contain) and
// VITE_SUPABASE_URL (the origin the CSP must allow). Retries for a short while, because a new
// version takes a moment to reach every location. Exit code 1 means the deploy is bad.
// docs/adr/0049 says why each check exists.

const base = new URL(process.argv[2] ?? '')
const sha = process.env.EXPECT_SHA ?? ''
const supabase = new URL(process.env.VITE_SUPABASE_URL ?? '')
if (!sha) throw new Error('EXPECT_SHA is empty')

// Exact values: a header set by two rules would be joined with a comma and no longer match.
const HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'strict-transport-security': 'max-age=31536000',
}
const FILES = {
  '/robots.txt': /^text\/plain/,
  '/.well-known/security.txt': /^text\/plain/,
  '/sitemap.xml': /xml/,
  '/manifest.webmanifest': /json/,
  '/og-image.png': /^image\/png/,
  '/favicon.ico': /^image\/(x-icon|vnd\.microsoft\.icon)/,
}
const APP_PATHS = ['/play', '/privacy', '/b/x', '/b/x/s']
// The Workers default: a browser asks before it reuses a file (ADR 0075).
const REVALIDATE = 'public, max-age=0, must-revalidate'
const NEVER = ['set-cookie']
// Cloudflare adds these on workers.dev and does not redirect http there: a warning, not a failure.
// A custom domain with its own settings is the fix (docs/adr/0049).
const WARN = ['report-to', 'nel']

const get = (path, init) => fetch(new URL(path, base), { redirect: 'manual', ...init })

async function check() {
  const errors = []
  const fail = (message) => errors.push(message)
  const warnings = new Set()

  const home = await get('/')
  const html = await home.text()
  if (home.status !== 200 || !/<div id="root"/.test(html)) fail('/ is not the app with 200')
  const scripts = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1])
  if (scripts.length === 0) fail('/ has no script')

  for (const [path, type] of Object.entries(FILES)) {
    const res = await get(path)
    const contentType = res.headers.get('content-type') ?? ''
    if (res.status !== 200 || !type.test(contentType)) fail(`${path}: ${res.status} ${contentType}`)
  }
  const robots = await (await get('/robots.txt')).text()
  if (!/^Disallow: \/b\/\*\/s$/m.test(robots)) fail('robots.txt does not disallow the session path')

  for (const path of APP_PATHS) {
    const res = await get(path)
    const body = await res.text()
    if (res.status !== 200 || !/<div id="root"/.test(body)) fail(`${path} is not the app with 200`)
  }

  const asset = scripts.find((s) => s.startsWith('/assets/'))
  const pages = ['/', '/play', '/b/x/s', ...(asset ? [asset] : []), '/robots.txt']
  for (const path of pages) {
    const res = await get(path)
    for (const [name, expected] of Object.entries(HEADERS))
      if (res.headers.get(name) !== expected) fail(`${path}: ${name} is ${res.headers.get(name)}`)
    for (const name of NEVER) if (res.headers.has(name)) fail(`${path}: has ${name}`)
    for (const name of WARN) if (res.headers.has(name)) warnings.add(`${name} header is present`)
    // The CSP has no comma of its own, so one means two rules set it.
    const csp = res.headers.get('content-security-policy') ?? ''
    if (!csp || csp.includes(',')) fail(`${path}: the CSP is missing or set twice`)
    if (path === '/') {
      for (const part of [`https://${supabase.host}`, `wss://${supabase.host}`])
        if (!csp.includes(part)) fail(`the CSP does not name ${part}`)
      if (/\*\.supabase\.co/.test(csp)) fail('the CSP still allows every Supabase project')
    }
  }

  if (asset) {
    const res = await get(asset)
    const script = await res.text()
    if (res.headers.get('cache-control') !== REVALIDATE)
      fail(`${asset}: cache-control ${res.headers.get('cache-control')}`)
    if (!script.includes(sha)) fail(`${asset} does not contain ${sha}`)
  }
  const missing = await get('/assets/missing.js')
  // It is the app with 200, so a browser that kept it would serve a page where a script belongs.
  if (missing.headers.get('cache-control') !== REVALIDATE)
    fail(`/assets/missing.js: cache-control ${missing.headers.get('cache-control')}`)
  const index = await get('/')
  if (index.headers.get('cache-control') !== REVALIDATE) fail(`/ cache-control ${index.headers.get('cache-control')}`)

  const plain = await fetch(`http://${base.host}/`, { redirect: 'manual' })
  const where = plain.headers.get('location') ?? ''
  if (![301, 302, 307, 308].includes(plain.status) || !where.startsWith('https://'))
    warnings.add(`http:// answers ${plain.status} and does not redirect to https`)

  return { errors, warnings }
}

let errors = []
let warnings = new Set()
for (let attempt = 1; attempt <= 6; attempt++) {
  try {
    ;({ errors, warnings } = await check())
  } catch (error) {
    errors = [String(error)]
  }
  if (errors.length === 0) break
  console.log(`Attempt ${attempt} failed:\n  ${errors.join('\n  ')}`)
  if (attempt < 6) await new Promise((resolve) => setTimeout(resolve, 10_000))
}
if (errors.length > 0) {
  console.error('The deploy check failed.')
  process.exit(1)
}
for (const warning of warnings) console.log(`::warning::${warning}`)
console.log(`The deploy check passed for ${base.origin}.`)
