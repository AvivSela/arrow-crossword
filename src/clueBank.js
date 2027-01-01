// @ts-check
// The only module that queries clue_bank. Entries are private to their owner (RLS).
// The answer never changes after insert. Authors cannot delete an entry, only archive it; a moderator's picture
// take-down (migration 0032) does delete entries.

import { supabase } from './supabaseClient'
import { checkClue, checkClueInput, pairKey } from './clueBankRules'
import { QUOTA_EXCEEDED, UNIQUE_VIOLATION } from './supabaseErrors'

// The API cuts a response at its row cap without an error, so read on until a page comes back empty
// (a short page is not the end: the cap may be below PAGE). `id` breaks ties, keeping pages stable.
const PAGE = 1000
/** @param {() => any} query */
async function readAll(query) {
  /** @type {any[]} */
  const rows = []
  for (;;) {
    const { data, error } = await query()
      .order('created_at', { ascending: false })
      .order('id')
      .range(rows.length, rows.length + PAGE - 1)
    if (error) return { data: null, error }
    if (!data.length) return { data: rows, error: null }
    rows.push(...data)
  }
}

export async function listClues() {
  return readAll(() => supabase.from('clue_bank').select('*').is('archived_at', null))
}

export async function listArchivedClues() {
  return readAll(() => supabase.from('clue_bank').select('*').not('archived_at', 'is', null))
}

// The answers of entries a moderator's take-down deleted (migration 0038); ids with no row are left out.
/** @param {string[]} ids */
export async function listRemovedClues(ids) {
  return supabase.from('removed_clues').select('id, answer').in('id', ids)
}

// Every clue including archived ones: drafts keep resolving a clue after it is archived.
export async function listAllForResolution() {
  return readAll(() => supabase.from('clue_bank').select('*'))
}

// Find-or-create; un-archives a reused entry. `data` is in input order, `inserted` holds the new ids. Not a plain
// upsert: PostgREST lists every payload column in DO UPDATE SET, and `answer` has no UPDATE grant (0005).
/**
 * @param {{ clue: string, answer: string, image?: string }[]} pairs
 * @returns {Promise<{ data?: any[], inserted?: string[], error?: { message: string, code?: string, reason?: string } }>}
 */
export async function findOrCreateClues(pairs) {
  /** @type {{ clue: string, answer: string, image?: string }[]} */
  const checked = []
  for (const p of pairs) {
    const ok = checkClueInput(p)
    if (ok.error !== undefined) return { error: { message: ok.error, reason: ok.reason } }
    checked.push(ok)
  }
  if (!checked.length) return { data: [] }

  const attempt = async () => {
    const answers = [...new Set(checked.map((p) => p.answer))]
    const found = await readAll(() => supabase.from('clue_bank').select('*').in('answer', answers))
    if (found.error) return { error: found.error }
    const byKey = new Map((found.data ?? []).map((r) => [pairKey(r), r]))

    const missing = [...new Map(checked.filter((p) => !byKey.has(pairKey(p))).map((p) => [pairKey(p), p])).values()]
    /** @type {string[]} */
    let inserted = []
    if (missing.length) {
      const created = await supabase.from('clue_bank').insert(missing).select('*')
      if (created.error) {
        const { code, message } = created.error
        // On this insert the quota code can only be the clue limit (0019).
        return { error: code === QUOTA_EXCEEDED ? { code, message, reason: 'clueLimit' } : created.error }
      }
      for (const r of created.data) byKey.set(pairKey(r), r)
      inserted = created.data.map((r) => r.id)
    }

    const wanted = new Set(checked.map(pairKey))
    const archivedIds = [...byKey].filter(([k, r]) => wanted.has(k) && r.archived_at).map(([, r]) => r.id)
    if (archivedIds.length) {
      const revived = await supabase.from('clue_bank').update({ archived_at: null }).in('id', archivedIds).select('*')
      if (revived.error) return { error: revived.error }
      for (const r of revived.data) byKey.set(pairKey(r), r)
    }
    return { data: checked.map((p) => byKey.get(pairKey(p))), inserted }
  }

  const first = await attempt()
  // A concurrent commit of the same pair can win the insert; the retry finds it.
  return first.error?.code === UNIQUE_VIOLATION ? attempt() : first
}

/** @param {{ clue: string, answer: string, image?: string }} pair */
export async function findOrCreateClue(pair) {
  const { data, inserted, error } = await findOrCreateClues([pair])
  return error ? { error } : { data: data?.[0], inserted: Boolean(inserted?.length) }
}

/** @param {string} id @param {string} clue @param {boolean} [picture] the text is a picture's description */
export async function updateClueText(id, clue, picture = false) {
  const ok = checkClue(clue, picture)
  if (ok.error) return { error: { message: ok.error, reason: ok.reason } }
  return supabase.from('clue_bank').update({ clue: ok.value }).eq('id', id).select('*').single()
}

/** @param {string} id */
export async function archiveClue(id) {
  return supabase.from('clue_bank').update({ archived_at: new Date().toISOString() }).eq('id', id).select('id')
}

/** @param {string} id */
export async function restoreClue(id) {
  return supabase.from('clue_bank').update({ archived_at: null }).eq('id', id).select('*')
}
