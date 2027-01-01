// @ts-check
// The only caller of the moderation functions (supabase/migrations/0015_admin.sql). The database decides who is a
// moderator; see docs/architecture.md.

import { removeImages } from './boardImages'
import { supabase } from './supabaseClient'

/** @import { AdminBoardRow, AdminPictureRow, Functions } from './dbTypes.js' */

// admin_boards() raises this for anyone who is not a moderator.
export const NOT_MODERATOR = '42501'

// The exact count shows when the API row limit has cut the list.
export const listAdminBoards = () => supabase.rpc('admin_boards', {}, { count: 'exact' })

// updated_at goes back exactly as received: if the board changed since, the database refuses to list it (unlist and
// take down of a published board still apply).
/**
 * @param {Pick<AdminBoardRow, 'id' | 'updated_at'>} board
 * @param {Functions['admin_moderate']['Args']['p_action']} action
 */
export const moderateBoard = (board, action) =>
  supabase.rpc('admin_moderate', { p_board_id: board.id, p_action: action, p_seen_updated_at: board.updated_at })

// Pictures (migration 0032). The list is paged: pass the last row as `after` for the next page; `owner` is an
// author's shortened id.
export const pictureStats = () => supabase.rpc('admin_picture_stats')

/**
 * @param {{ unused?: boolean, owner?: string | null,
 *   after?: Pick<AdminPictureRow, 'created_at' | 'name'> | null }} [options]
 */
export const listPictures = ({ unused = false, owner = null, after = null } = {}) =>
  supabase.rpc('admin_pictures', {
    p_unused: unused,
    p_owner_short: owner,
    p_after_created: after?.created_at ?? null,
    p_after_name: after?.name ?? null,
  })

// Who wrote a row: the display name, else the email, else the short id. `hint` tells authors with the same name
// apart; it is empty when the label is already the only thing known.
/** @param {{ owner_name: string | null, owner_email: string | null, owner_short: string | null }} row */
export const authorOf = (row) => {
  const label = row.owner_name || row.owner_email || row.owner_short || null
  const hint = [row.owner_name && row.owner_email, row.owner_short].filter(Boolean).join(' · ')
  return { label, hint: hint === label ? '' : hint }
}

/** @param {number} bytes */
export const kilobytes = (bytes) => `${Math.max(1, Math.round(bytes / 1024))} KB`

// Removes the boards and clues that use the file; the file itself is deleted by deletePictures afterwards.
/** @param {string} name */
export const takeDownPicture = (name) => supabase.rpc('admin_take_down_picture', { p_name: name })

// Deletes files through the Storage API, then names the moderator in the log: Storage deletes without the user's
// identity, so the trigger logs admin_id null (migration 0035). A failed log call does not undo the delete.
/**
 * @param {string[]} names
 * @returns {Promise<{ error?: Error }>}
 */
export async function deletePictures(names) {
  const { error } = await removeImages(names)
  if (error) return { error }
  const { error: logError } = await supabase.rpc('admin_log_picture_removals', { p_names: names })
  if (logError) console.error('admin_log_picture_removals failed', logError)
  return {}
}

/** @param {{ message?: string }} error */
export const isStale = (error) => /the board changed/i.test(error.message ?? '')

/** @param {Pick<AdminBoardRow, 'status' | 'reviewed_at'>} board */
export const isWaiting = (board) => board.status === 'published' && !board.reviewed_at

/** @param {Pick<AdminBoardRow, 'published_at'>} a @param {Pick<AdminBoardRow, 'published_at'>} b */
const byPublished = (a, b) => String(a.published_at ?? '').localeCompare(String(b.published_at ?? ''))

// The review queue, oldest first.
/** @template {Pick<AdminBoardRow, 'status' | 'reviewed_at' | 'published_at'>} T @param {T[]} boards */
export const queueOf = (boards) => boards.filter(isWaiting).sort(byPublished)
/** @template {Pick<AdminBoardRow, 'published_at'>} T @param {T[]} boards */
export const newestFirst = (boards) => [...boards].sort((a, b) => byPublished(b, a))
