import { createClient } from '@supabase/supabase-js'

// Load check for the session rate limits (0027): fires 1,000 session inserts at once and then tries to pass
// as another client with forged headers. Use a separate TEST project only: it leaves session rows behind and
// uses up this client's limit. It reads TEST_ variables on purpose, so the app's own settings cannot point
// it at production. Needs one published board there.

const { TEST_SUPABASE_URL: url, TEST_SUPABASE_ANON_KEY: key } = process.env
if (!url || !key) {
  console.error('Set TEST_SUPABASE_URL and TEST_SUPABASE_ANON_KEY (a test project, never production)')
  process.exit(1)
}

const connect = (headers = {}) => createClient(url, key, { auth: { persistSession: false }, global: { headers } })
const supabase = connect()

const { data: boards, error } = await supabase.from('boards').select('id').eq('status', 'published').limit(1)
if (error || !boards.length) {
  console.error('No published board to test against', error?.message ?? '')
  process.exit(1)
}
const create = async (client = supabase) =>
  (await client.from('solver_sessions').insert({ board_id: boards[0].id, filled_cells: {} })).status

let failed = false
const report = (ok, name, detail) => {
  if (!ok) failed = true
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name} (${detail})`)
}

const counts = {}
let left = 1000
const worker = async () => {
  while (left-- > 0) {
    const status = await create()
    counts[status] = (counts[status] ?? 0) + 1
  }
}
const started = Date.now()
await Promise.all(Array.from({ length: 50 }, worker))
const seconds = Math.round((Date.now() - started) / 1000)

// 10 a minute; a run that crosses a minute boundary can get a second batch.
const created = counts[201] ?? 0
const allowed = 10 * (Math.floor(seconds / 60) + 2)
report(
  created > 0 && created <= allowed && created + (counts[429] ?? 0) === 1000,
  '1,000 sessions are throttled',
  `${seconds}s, by status: ${JSON.stringify(counts)}`
)

const forged = connect({ 'x-forwarded-for': '198.51.100.7', 'x-real-ip': '198.51.100.7' })
const forgedCf = connect({ 'cf-connecting-ip': '198.51.100.8' })
for (const [name, client] of [
  ['forged x-forwarded-for', forged],
  ['forged cf-connecting-ip', forgedCf],
]) {
  // Only meaningful while this client is refused; a minute boundary would let both through.
  const before = await create()
  const status = await create(client)
  const after = await create()
  const seen = `${before}, ${status}, ${after}`
  if (before !== 429) console.log(`SKIP ${name}: the limit window moved on, run again (${seen})`)
  else report(!(status === 201 && after === 429), `${name} does not pass as another client`, seen)
}

console.log(`
One more check, in the test project's SQL editor. It must return 0: anything else means the client address
does not reach the database, and every client shares one limit.
  select count(*) from rate_limits where bucket like 'new:client-%:' ||
    encode(sha256(convert_to((select salt from rate_limit_salt) || 'unknown', 'UTF8')), 'hex');`)

process.exit(failed ? 1 : 0)
