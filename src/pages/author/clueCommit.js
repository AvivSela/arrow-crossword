// @ts-check
// Which typed clues the board editor saves to the bank, which are still on their way, and how a saved entry reaches
// the draft. Pure (useClueCommit.js saves). A save is named by its text, not its place in the list: that shifts on
// delete, resize and undo.

import { link } from '../../boardDrafts'
import { checkClueInput, pairKey } from '../../clueBankRules'

/** @typedef {import('../../types.js').Draft} Draft */
/** @typedef {import('../../types.js').Placement} Placement */
/** @typedef {Record<string, unknown>} Errors entry key -> why its last save failed */

/** The key of the text a placement holds, or null if it is no clue to save. @param {Placement['snapshot']} snapshot */
export const entryKey = (snapshot) => {
  const ok = checkClueInput(snapshot)
  return ok.error === undefined ? pairKey(ok) : null
}

/** @param {Errors} errors @param {string | null} key */
const failed = (errors, key) => Boolean(errors[String(key)])

/**
 * The ids, as the board names them, of the unlinked clues that are not errors yet: the one being edited and those
 * being saved, unless their save failed.
 * @param {Placement[]} placements
 * @param {{ id: string }[]} named the board's placements, in the same order
 * @param {{ editing: number | null, committing: (string | null)[], errors: Errors }} state
 * @returns {string[]}
 */
export const pendingClueIds = (placements, named, { editing, committing, errors }) =>
  placements.flatMap((p, i) => {
    if (p.clueId != null) return []
    const key = entryKey(p.snapshot)
    const busy = i === editing || committing.includes(key)
    return busy && !failed(errors, key) ? [named[i].id] : []
  })

/**
 * The indexes to try to save when the draft or the selection changes: every clue but the one being edited, those
 * untouched since opening and those whose save failed. Saving skips the ones that are not ready.
 * @param {Placement[]} placements
 * @param {{ editing: number | null, opened: Placement[], errors: Errors }} state
 * @returns {number[]}
 */
export const sweepTargets = (placements, { editing, opened, errors }) =>
  placements.flatMap((p, i) => (i === editing || opened.includes(p) || failed(errors, entryKey(p.snapshot)) ? [] : [i]))

/**
 * Links a saved entry to the unlinked clues that still hold its text. `drop` lists the entries nothing wants any
 * more: those the clues replaced, or the saved one itself if no clue holds that text, and then `draft` comes back
 * as it was.
 * @param {Draft} draft
 * @param {string | null} key the text that was saved
 * @param {{ id: string, clue: string, answer: string, image?: string | null }} entry a bank row
 * @returns {{ draft: Draft, drop: string[] }}
 */
export function linkSaved(draft, key, entry) {
  const waiting = (/** @type {Placement} */ p) => p.clueId == null && entryKey(p.snapshot) === key
  const linked = draft.placements.filter(waiting)
  if (linked.length === 0) return { draft, drop: [entry.id] }
  return {
    draft: { ...draft, placements: draft.placements.map((p) => (waiting(p) ? link(p, entry) : p)) },
    drop: linked.flatMap(({ replacesId }) => (replacesId != null && replacesId !== entry.id ? [replacesId] : [])),
  }
}
