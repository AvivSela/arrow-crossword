// The caller's likes, for the hearts and the Liked tab. Signed out it asks the database nothing: a press only
// opens the sign-in prompt for that board.

import { useEffect, useState } from 'react'
import { useAuth } from './auth/useAuth'
import { isLikeLimit, likeBoard, listLikedIds, unlikeBoard } from './likes'
import { watchWrite } from './supabaseErrors'

// What is known for one user (or none). `key` is new each time, so a late reply can tell it is stale.
const blank = (userId) => ({
  key: {},
  userId,
  ids: null, // Set of liked board ids once loaded
  loadFailed: false,
  pending: new Set(), // board ids with a write on its way
  errors: {}, // board id -> 'failed' | 'limit'
  prompt: null, // board id the sign-in prompt is open for
})

const withMember = (set, id, member) => {
  const next = new Set(set)
  if (member) next.add(id)
  else next.delete(id)
  return next
}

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

  // Applies a change unless the user has changed since `key` was made.
  const patch = (of, change) => setState((s) => (s.key === of ? { ...s, ...change(s) } : s))

  useEffect(() => {
    if (!userId) return
    let active = true
    const apply = (change) => active && setState((s) => (s.key === key ? { ...s, ...change } : s))
    const fail = (error) => {
      console.error('listLikedIds failed', error)
      apply({ loadFailed: true })
    }
    listLikedIds().then(
      ({ data, error }) => (error ? fail(error) : apply({ ids: new Set(data), loadFailed: false })),
      fail
    )
    return () => {
      active = false
    }
  }, [userId, key])

  // Flips the heart at once and flips it back if the write fails.
  function toggle(boardId) {
    if (loading) return
    if (!userId) return patch(key, () => ({ prompt: boardId }))
    if (!state.ids || state.pending.has(boardId)) return

    const liked = state.ids.has(boardId)
    patch(key, (s) => ({
      ids: withMember(s.ids, boardId, !liked),
      pending: withMember(s.pending, boardId, true),
      errors: { ...s.errors, [boardId]: undefined },
    }))
    watchWrite(
      liked ? 'unlikeBoard' : 'likeBoard',
      liked ? unlikeBoard(boardId) : likeBoard(boardId),
      (error) =>
        patch(key, (s) => ({
          ids: withMember(s.ids, boardId, liked),
          pending: withMember(s.pending, boardId, false),
          errors: { ...s.errors, [boardId]: isLikeLimit(error) ? 'limit' : 'failed' },
        })),
      () => patch(key, (s) => ({ pending: withMember(s.pending, boardId, false) }))
    )
  }

  return {
    loaded: state.ids !== null,
    // No heart can be pressed while this is false.
    ready: !loading && (!userId || state.ids !== null),
    loadFailed: state.loadFailed,
    isLiked: (boardId) => !!state.ids?.has(boardId),
    errorFor: (boardId) => state.errors[boardId],
    promptFor: (boardId) => state.prompt === boardId,
    closePrompt: () => patch(key, () => ({ prompt: null })),
    toggle,
    signIn,
  }
}
