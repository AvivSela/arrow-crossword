import { createClient } from '@supabase/supabase-js'

// Anon-key smoke test for the boards and sessions access rules (see supabase/tests/rls-check.sql for the
// full check). The session checks need 0017; "sessions cannot be listed" fails until 0018 is run too. Reads VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY from process.env.
// The board write checks need 0002. Safe either way: every write it attempts is either a no-op if it
// were to succeed (same-value update, never-matching delete) or is made on a draft.
// It leaves one empty-ish solver_sessions row behind (anon cannot delete sessions).

const { VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: key } = process.env
if (!url || !key) {
  console.error('Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in the environment')
  process.exit(1)
}

const supabase = createClient(url, key, { auth: { persistSession: false } })

let failed = false
const report = (ok, name, detail = '') => {
  if (!ok) failed = true
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`)
}
// For reads: closed if PostgREST errors, or if RLS silently filtered it to 0 rows.
const rejected = ({ data, error }) => !!error || (Array.isArray(data) && data.length === 0)

// 1. select returns only published rows
const { data: boards, error: selectError } = await supabase.from('boards').select('*')
if (selectError) {
  report(false, 'select boards', selectError.message)
  process.exit(1)
}
const nonPublished = boards.filter((b) => b.status !== 'published')
report(
  boards.length > 0 && nonPublished.length === 0,
  'select boards returns only published rows',
  `${boards.length} rows, ${nonPublished.length} not published`
)

const target = boards[0]
if (!target) {
  console.error('No published board to test against')
  process.exit(1)
}

// 2. insert / update / delete rejected. Only a permission error (42501) counts: no rows or another error
// would also be the answer if anon had the privilege.
const denied = (name, { error }) =>
  report(error?.code === '42501', name, error ? `${error.code}: ${error.message}` : 'no error')
// The row is a draft so that, if the insert wrongly succeeded, it would not go public.
const ins = await supabase
  .from('boards')
  .insert({ id: 'rls-smoke-probe', title: 'rls-smoke', status: 'draft', rows: 1, cols: 1, cells: [], placements: [] })
  .select()
denied('insert on boards rejected', ins)

// Same-value update: harmless if it were to go through.
const upd = await supabase.from('boards').update({ title: target.title }).eq('id', target.id).select()
denied('update on boards rejected', upd)

// The predicate can never match, so nothing is deleted even if the policy is wrong.
// A revoked privilege (0002) is still reported: it is checked before any row is read.
const del = await supabase
  .from('boards')
  .delete()
  .eq('id', target.id)
  .eq('title', '__rls_smoke_never_matches__')
  .select()
denied('delete on boards rejected', del)

// 3. sessions still work: create one, set a cell through the RPC, read it back
const sessionId = crypto.randomUUID()
const created = await supabase.from('solver_sessions').insert({ id: sessionId, board_id: target.id, filled_cells: {} })
report(!created.error, 'create session', created.error?.message)

const setCell = await supabase.rpc('set_cell', { p_session_id: sessionId, p_key: '0,0', p_letter: 'א' })
report(!setCell.error, 'set_cell rpc', setCell.error?.message)

const { data: session, error: sessionError } = await supabase
  .rpc('get_session', { p_session_id: sessionId })
  .maybeSingle()
report(
  !sessionError && session?.filled_cells?.['0,0'] === 'א',
  'set_cell wrote the letter',
  sessionError?.message ?? JSON.stringify(session?.filled_cells)
)

// The table itself is closed: a permission error, or no rows.
const listed = await supabase.from('solver_sessions').select('id').limit(1)
report(rejected(listed), 'sessions cannot be listed', listed.error?.code ?? `${listed.data.length} rows`)

const prefilled = await supabase
  .from('solver_sessions')
  .insert({ id: crypto.randomUUID(), board_id: target.id, filled_cells: {}, pencil_cells: { '0,0': 'א' } })
report(!!prefilled.error, 'prefilled session rejected', prefilled.error?.code ?? 'call succeeded')

// 4. publish_board must be denied to anon once 0003 is deployed (42501); SKIP while the RPC is missing
const pub = await supabase.rpc('publish_board', { p_board_id: target.id })
if (pub.error?.code === 'PGRST202') {
  console.log('SKIP publish_board (not deployed)')
} else {
  report(
    pub.error?.code === '42501',
    'publish_board rejected for anon',
    pub.error ? `${pub.error.code}: ${pub.error.message}` : 'call succeeded'
  )
}

// 5. the admin functions must be denied to anon once 0015 is deployed; SKIP while they are missing.
// The ids match no board, so nothing changes even if a call wrongly got through.
for (const [name, args] of [
  ['admin_boards', {}],
  [
    'admin_moderate',
    { p_board_id: 'rls-smoke-probe', p_action: 'unlist', p_seen_updated_at: new Date().toISOString() },
  ],
]) {
  const res = await supabase.rpc(name, args)
  if (res.error?.code === 'PGRST202') {
    console.log(`SKIP ${name} (not deployed)`)
  } else {
    report(
      res.error?.code === '42501',
      `${name} rejected for anon`,
      res.error ? `${res.error.code}: ${res.error.message}` : 'call succeeded'
    )
  }
}

// 6. set_board_text must be denied to anon once 0016 is deployed; SKIP while it is missing.
const text = await supabase.rpc('set_board_text', { p_board_id: 'rls-smoke-probe', p_title: 'x', p_description: '' })
if (text.error?.code === 'PGRST202') {
  console.log('SKIP set_board_text (not deployed)')
} else {
  report(
    text.error?.code === '42501',
    'set_board_text rejected for anon',
    text.error ? `${text.error.code}: ${text.error.message}` : 'call succeeded'
  )
}

process.exit(failed ? 1 : 0)
