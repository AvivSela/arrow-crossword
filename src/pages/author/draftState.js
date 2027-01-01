// @ts-check
// Decisions about the draft page's state, as plain values.

import { sameValue, toRow } from '../../boardDrafts'

/** @param {{ snapshot: object }} placement */
const snapshotOf = (placement) => placement.snapshot

// toRow omits a pending placement's text, so compare the working snapshots as well.
/** @type {(a: any, b: any) => boolean} */
const sameContent = (a, b) =>
  sameValue([toRow(a), a.placements.map(snapshotOf)], [toRow(b), b.placements.map(snapshotOf)])

/**
 * The browser copy to offer for restore: one with unsaved edits that differs from the server's, else null.
 * @param {{ draft: object, dirty: boolean, base?: string } | null} local
 * @param {any} serverDraft
 */
export function restorableCopy(local, serverDraft) {
  if (!local?.dirty) return null
  // A copy saved before boards had a description takes the server's.
  const copy = { ...local, draft: /** @type {any} */ ({ description: serverDraft.description, ...local.draft }) }
  return sameContent(copy.draft, serverDraft) ? null : copy
}

/**
 * True for the copy an import just wrote, holding the text the row cannot: it is applied, not offered.
 * @param {object | null | undefined} imported
 * @param {{ base?: string } | null} found
 * @param {{ updated_at: string }} row
 */
export function importArrived(imported, found, row) {
  return Boolean(imported && found && found.base === row.updated_at)
}

/**
 * True when restoring must stop at a conflict: the copy's edits were made on top of an older save and would
 * replace what was saved since. Not when the row already holds them: the reply to a save can be lost with the page.
 * @param {{ draft: any, base?: string }} copy
 * @param {{ updated_at: string }} row
 * @param {any} serverDraft
 */
export function restoreIsConflict(copy, row, serverDraft) {
  const olderBase = Boolean(copy.base && copy.base !== row.updated_at)
  return olderBase && !sameValue(toRow(copy.draft), toRow(serverDraft))
}

/**
 * Which save state or warning the draft page shows above the grid. None on a read-only board, nor while restoring
 * is offered: it would describe the row, not the edits that were found.
 * @param {{ readOnly: boolean, restorable: object | null, status: string, sessionRejected: boolean }} state
 * @returns {'deleted' | 'conflict' | 'sessionRejected' | 'saveState' | null}
 */
export function noticeKind({ readOnly, restorable, status, sessionRejected }) {
  if (readOnly || restorable) return null
  if (status === 'deleted' || status === 'conflict') return status
  // Only while a save is still being tried: a later refusal is the news.
  if (sessionRejected && (status === 'saving' || status === 'retrying')) return 'sessionRejected'
  return 'saveState'
}

/**
 * The placements of a published board whose bank text no longer matches the frozen one. `n` is the clue number.
 * @param {{ id: string, clueId?: string | null, snapshot?: { clue?: string } }[]} placements
 * @param {{ id: string, clue: string }[]} bank
 */
export function staleClues(placements, bank) {
  const byId = new Map(bank.map((c) => [c.id, c]))
  return placements.flatMap((p, i) => {
    const entry = p.clueId ? byId.get(p.clueId) : null
    return entry && entry.clue !== p.snapshot?.clue
      ? [{ id: p.id, n: i + 1, from: p.snapshot?.clue ?? '', to: entry.clue }]
      : []
  })
}

/**
 * Whether Publish and its confirm button are disabled. The confirm button allows an unsaved draft: publishing saves
 * it first.
 * @param {{ errors: number, pending: number, status: string, publishing: boolean, uploading: boolean,
 *   checking: boolean, restoring: boolean }} state
 */
export function publishGate({ errors, pending, status, publishing, uploading, checking, restoring }) {
  const confirmDisabled = publishing || uploading || checking || errors > 0 || pending > 0
  return { confirmDisabled, blocked: confirmDisabled || status !== 'saved' || restoring }
}
