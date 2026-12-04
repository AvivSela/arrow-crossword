// @ts-check
// The only module that queries board_likes. Likes are private to their owner (RLS limits every row to the
// caller), so no query names a user.

import { supabase } from './supabaseClient'
import { QUOTA_EXCEEDED, UNIQUE_VIOLATION } from './supabaseErrors'

// The caller's liked board ids.
export async function listLikedIds() {
  const { data, error } = await supabase.from('board_likes').select('board_id')
  return { data: data?.map((r) => r.board_id), error }
}

// The liked boards, newest like first. The status filter is needed: an owner can read their own removed board.
export async function listLikedBoards() {
  const { data, error } = await supabase
    .from('board_likes')
    .select('created_at, boards!inner(id, title, rows, cols)')
    .eq('boards.status', 'published')
    .order('created_at', { ascending: false })
  return { data: data?.map((r) => /** @type {any} */ (r.boards)), error }
}

// user_id comes from the column default. Liking a liked board is success.
/** @param {string} boardId */
export async function likeBoard(boardId) {
  const { error } = await supabase.from('board_likes').insert({ board_id: boardId })
  return { error: error?.code === UNIQUE_VIOLATION ? null : error }
}

// Deleting no row is success.
/** @param {string} boardId */
export async function unlikeBoard(boardId) {
  const { error } = await supabase.from('board_likes').delete().eq('board_id', boardId)
  return { error }
}

// The database refused a like: this user already has as many as it allows.
/** @param {{ code?: string } | null | undefined} error */
export const isLikeLimit = (error) => error?.code === QUOTA_EXCEEDED
