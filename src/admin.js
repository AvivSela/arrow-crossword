// The only caller of the moderation functions (supabase/migrations/0015_admin.sql). The database decides who is a
// moderator; see docs/architecture.md.

import { supabase } from './supabaseClient'

// admin_boards() raises this for anyone who is not a moderator.
export const NOT_MODERATOR = '42501'

// The exact count shows when the API row limit has cut the list.
export const listAdminBoards = () => supabase.rpc('admin_boards', {}, { count: 'exact' })

// updated_at goes back exactly as received: if the board changed since, the database refuses to list it (unlist and
// take down of a published board still apply).
export const moderateBoard = (board, action) =>
  supabase.rpc('admin_moderate', { p_board_id: board.id, p_action: action, p_seen_updated_at: board.updated_at })

export const isStale = (error) => /the board changed/i.test(error.message ?? '')

export const isWaiting = (board) => board.status === 'published' && !board.reviewed_at

const byPublished = (a, b) => String(a.published_at ?? '').localeCompare(String(b.published_at ?? ''))

// The review queue, oldest first.
export const queueOf = (boards) => boards.filter(isWaiting).sort(byPublished)
export const newestFirst = (boards) => [...boards].sort((a, b) => byPublished(b, a))
