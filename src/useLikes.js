// @ts-check
// The caller's likes, for the hearts and the Liked section. Signed out it asks the database nothing: a press only
// opens the sign-in prompt for that board.

import { useEffect, useState } from 'react'
import { useAuth } from './auth/useAuth'
import { isLikeLimit, likeBoard, listLikedIds, unlikeBoard } from './likes'
import { watchWrite } from './supabaseErrors'

/** @import { AuthValue } from './auth/useAuth.js' */

/** @typedef {'failed' | 'limit'} LikeError */

/**
 * @typedef {{
 *   key: object,
 *   userId: string | null,
 *   ids: Set<string> | null,
 *   loadFailed: boolean,
 *   pending: Set<string>,
 *   errors: Record<string, LikeError | undefined>,
 *   prompt: string | null,
 * }} LikesState
 */

/**
 * What useLikes returns.
 * @typedef {{
 *   ready: boolean,
 *   loadFailed: boolean,
 *   isLiked: (boardId: string) => boolean,
 *   errorFor: (boardId: string) => LikeError | undefined,
 *   promptFor: (boardId: string) => boolean,
 *   closePrompt: () => void,
 *   toggle: (boardId: string) => void,
 *   include: (boardIds: string[]) => void,
 *   signIn: AuthValue['signIn'],
 * }} Likes
 */

/** @typedef {(s: LikesState) => Partial<LikesState> | null} LikesChange */

// What is known for one user (or none). `key` is new each time, so a late reply can tell it is stale.
/** @param {string | null} userId @returns {LikesState} */
const blank = (userId) => ({
  key: {},
  userId,
  ids: null, // Set of liked board ids once loaded
  loadFailed: false,
  pending: new Set(), // board ids with a write on its way
  errors: {}, // board id -> 'failed' | 'limit'
  prompt: null, // board id the sign-in prompt is open for
})

/** @param {Set<string> | null} set @param {string} id @param {boolean} member */
const withMember = (set, id, member) => {
  const next = new Set(set)
  if (member) next.add(id)
  else next.delete(id)
  return next
}

// A state updater that applies `change` unless the user has changed since `key` was made.
const forKey = (/** @type {object} */ key, /** @type {LikesChange} */ change) => (/** @type {LikesState} */ s) =>
  s.key === key ? { ...s, ...change(s) } : s

/** @returns {Likes} */
export function useLikes() {
  const { user, loading, signIn } = useAuth()
  const userId = user?.id ?? null
  const [stored, setState] = useState(() => blank(userId))
  // A sign-out or another user starts from nothing in this same render, so earlier hearts are never shown.
  let state = stored
  if (stored.userId !== userId) {
    state = blank(userId)
    setState(state)
  }
  const { key } = state

  const patch = (/** @type {LikesChange} */ change) => setState(forKey(key, change))

  useEffect(() => {
    if (!userId) return
    let active = true
    const apply = (/** @type {Partial<LikesState>} */ change) => active && setState(forKey(key, () => change))
    const fail = (/** @type {unknown} */ error) => {
      console.error('listLikedIds failed', error)
      apply({ loadFailed: true })
    }
    listLikedIds().then(({ data, error }) => (error ? fail(error) : apply({ ids: new Set(data) })), fail)
    return () => {
      active = false
    }
  }, [userId, key])

  // No heart can be pressed while this is false.
  const ready = !loading && (!userId || state.ids !== null)

  // Boards just read as liked: one liked elsewhere since the ids were loaded gets its heart. A board pressed here
  // (toggle gives it a key in `errors`) keeps what is known here, as that read may be older than the press.
  /** @param {string[]} boardIds */
  function include(boardIds) {
    patch((s) => s.ids && { ids: new Set([...s.ids, ...boardIds.filter((id) => !(id in s.errors))]) })
  }

  // Flips the heart at once and flips it back if the write fails.
  /** @param {string} boardId */
  function toggle(boardId) {
    if (!ready) return
    if (!userId) return patch(() => ({ prompt: boardId }))
    if (state.pending.has(boardId)) return

    // ready and signed in: the ids are loaded.
    const liked = /** @type {Set<string>} */ (state.ids).has(boardId)
    patch((s) => ({
      ids: withMember(s.ids, boardId, !liked),
      pending: withMember(s.pending, boardId, true),
      errors: { ...s.errors, [boardId]: undefined },
    }))
    watchWrite(
      liked ? 'unlikeBoard' : 'likeBoard',
      liked ? unlikeBoard(boardId) : likeBoard(boardId),
      (error) =>
        patch((s) => ({
          ids: withMember(s.ids, boardId, liked),
          pending: withMember(s.pending, boardId, false),
          errors: { ...s.errors, [boardId]: isLikeLimit(error) ? 'limit' : 'failed' },
        })),
      () => patch((s) => ({ pending: withMember(s.pending, boardId, false) }))
    )
  }

  return {
    ready,
    loadFailed: state.loadFailed,
    isLiked: (/** @type {string} */ boardId) => !!state.ids?.has(boardId),
    errorFor: (/** @type {string} */ boardId) => state.errors[boardId],
    promptFor: (/** @type {string} */ boardId) => state.prompt === boardId,
    closePrompt: () => patch(() => ({ prompt: null })),
    toggle,
    include,
    signIn,
  }
}
