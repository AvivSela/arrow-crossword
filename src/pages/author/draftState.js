// @ts-check
// Decisions about the draft page's state, as plain values.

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
