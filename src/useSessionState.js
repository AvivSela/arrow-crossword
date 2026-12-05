import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './supabaseClient'
import { watchWrite } from './supabaseErrors'
import { analyzeBoard, expectedLetter, isSolved } from './boardRender'

// Shows the green "right" flash on `keys` for a second; a later flash replaces an earlier one.
function flashRight(setFlash, timer, keys) {
  clearTimeout(timer.current)
  setFlash(Object.fromEntries(keys.map((k) => [k, true])))
  timer.current = setTimeout(() => setFlash({}), 1000)
}

// The session row, readable only by its id (`get_session`); the table itself is closed to the API.
const readSession = (sessionId) => supabase.rpc('get_session', { p_session_id: sessionId }).maybeSingle()

// Loads the board and session row, keeps them in sync over Realtime Broadcast and owns every
// solver write (set_cell, set_pencil_cell, set_checked_cells, mark_completed).
// `status` is 'loading' | 'ready' | 'no-board' | 'no-session' | 'error'.
export function useSessionState(boardId, sessionId) {
  const [board, setBoard] = useState(null)
  const [filled, setFilled] = useState({})
  // Tentative letters, shared across the session; a cell holds a pen or a pencil letter, never both.
  const [pencil, setPencil] = useState({})
  // Cells a player checked and found wrong, shared across the session; cleared by typing over them.
  const [checked, setChecked] = useState({})
  // Cells a Check just found correct; a momentary flash, broadcast to the session but never stored.
  const [flash, setFlash] = useState({})
  const flashTimer = useRef(null)
  const channelRef = useRef(null)
  // Wrong marks fade after a few seconds: the checking client clears them for everyone.
  const wrongTimer = useRef(null)
  const pendingWrong = useRef(new Set())
  const [status, setStatus] = useState('loading')
  const [completedAt, setCompletedAt] = useState(null)
  // Set when a write to the session fails, so the player knows the last change may not have synced.
  const [syncError, setSyncError] = useState(false)
  // The newest session state shown; a slower read or an older message must not replace it.
  const revision = useRef(0)

  useEffect(() => {
    let cancelled = false
    revision.current = 0

    // Shows a session state, from a read or from the database's broadcast.
    const applyState = (state) => {
      if (cancelled || state.revision < revision.current) return
      revision.current = state.revision
      setFilled(state.filled_cells)
      setPencil(state.pencil_cells ?? {})
      setChecked(state.checked_cells ?? {})
      setCompletedAt(state.completed_at)
    }

    Promise.all([
      supabase.from('boards').select('*').eq('id', boardId).eq('status', 'published').maybeSingle(),
      readSession(sessionId),
    ])
      .then(([boardRes, sessionRes]) => {
        if (cancelled) return
        if (boardRes.error || sessionRes.error) return setStatus('error')
        if (!boardRes.data) return setStatus('no-board')
        // A session only exists on its own board; a mismatched URL is "not found".
        if (!sessionRes.data || sessionRes.data.board_id !== boardId) return setStatus('no-session')
        setBoard(boardRes.data)
        applyState(sessionRes.data)
        setStatus('ready')
      })
      .catch(() => !cancelled && setStatus('error'))

    const channel = supabase
      .channel(`session-${sessionId}`)
      // Sent by the database on every change to the row.
      .on('broadcast', { event: 'state' }, ({ payload }) => applyState(payload))
      // The green flash is not stored: the checking client broadcasts it so everyone sees the result.
      .on('broadcast', { event: 'flash' }, ({ payload }) => flashRight(setFlash, flashTimer, payload.keys))
      // Broadcasts are not replayed, so every join (the first and each rejoin) reads what it may have missed.
      // A failed read changes nothing: the next message or rejoin brings the state.
      .subscribe((state) => {
        if (state !== 'SUBSCRIBED') return
        readSession(sessionId).then(
          ({ data }) => data?.board_id === boardId && applyState(data),
          () => {}
        )
      })
    channelRef.current = channel

    return () => {
      cancelled = true
      channelRef.current = null
      supabase.removeChannel(channel)
    }
  }, [boardId, sessionId])

  // Cell coordinates, not positional index, so a cell shared by two
  // placements (a crossing) resolves to the same filled_cells entry.
  const analysis = useMemo(() => (board ? analyzeBoard(board) : null), [board])
  const byId = useMemo(() => (board ? new Map(board.placements.map((p) => [p.id, p])) : null), [board])

  // Derived on every render so all clients agree without any coordination.
  const solved = !!board && (completedAt != null || isSolved(board, filled))
  const needsStamp = solved && completedAt == null

  // Idempotent, so two clients noticing at once is harmless. Skipped when the
  // session is already stamped; a failure retries on the next change.
  useEffect(() => {
    // rpc() is a lazy builder: the request only goes out once it's awaited/then'd.
    if (needsStamp) watchWrite('mark_completed', supabase.rpc('mark_completed', { p_session_id: sessionId }))
  }, [needsStamp, sessionId])

  // A solver write whose failure shows the sync warning until the next one succeeds.
  // watchWrite awaits the lazy rpc() builder, which sends nothing until then'd.
  const sync = (name, args) =>
    watchWrite(
      name,
      supabase.rpc(name, { p_session_id: sessionId, ...args }),
      () => setSyncError(true),
      () => setSyncError(false)
    )

  // Drops the marks this client still owes a clear for (also run on unmount so none are left behind).
  const clearWrong = () => {
    clearTimeout(wrongTimer.current)
    const keys = [...pendingWrong.current]
    pendingWrong.current.clear()
    if (!keys.length) return
    setChecked((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !keys.includes(k))))
    sync('set_checked_cells', { p_keys: [], p_scope: keys })
  }
  const clearWrongRef = useRef(clearWrong)
  useEffect(() => {
    clearWrongRef.current = clearWrong
  })
  useEffect(
    () => () => {
      clearTimeout(flashTimer.current)
      clearWrongRef.current()
    },
    []
  )

  const writeCell = (key, letter, asPencil = false) => {
    if (solved) return
    if (asPencil) {
      // A guess never overwrites a committed letter (the server ignores it too).
      if (filled[key]) return
      setPencil(({ [key]: _prev, ...rest }) => (letter ? { ...rest, [key]: letter } : rest))
      sync('set_pencil_cell', { p_key: key, p_letter: letter })
      return
    }
    // A pen write (or clear) replaces any pencil letter, as set_cell does server-side.
    setPencil(({ [key]: _p, ...rest }) => rest)
    setChecked(({ [key]: _c, ...rest }) => rest)
    // Per-cell write via set_cell (atomic jsonb merge) so concurrent typing in
    // different cells can't clobber each other. An empty letter clears the key.
    setFilled(({ [key]: _prev, ...rest }) => (letter ? { ...rest, [key]: letter } : rest))
    sync('set_cell', { p_key: key, p_letter: letter })
  }

  // Marks the pen letters in `keys` that differ from the answer; empty cells and
  // pencil letters are skipped. Re-checking replaces the marks within the scope.
  const checkKeys = (keys) => {
    const wrong = keys.filter((k) => filled[k] && filled[k] !== expectedLetter(analysis, k))
    setChecked((prev) => {
      const next = { ...prev }
      keys.forEach((k) => delete next[k])
      wrong.forEach((k) => {
        next[k] = true
      })
      return next
    })
    const right = keys.filter((k) => filled[k] && filled[k] === expectedLetter(analysis, k))
    flashRight(setFlash, flashTimer, right)
    if (right.length) channelRef.current?.send({ type: 'broadcast', event: 'flash', payload: { keys: right } })
    keys.forEach((k) => pendingWrong.current.delete(k))
    wrong.forEach((k) => pendingWrong.current.add(k))
    clearTimeout(wrongTimer.current)
    if (pendingWrong.current.size) wrongTimer.current = setTimeout(clearWrong, 3000)
    sync('set_checked_cells', { p_keys: wrong, p_scope: keys })
  }

  const revealKeys = (keys) => {
    keys.forEach((k) => {
      const letter = expectedLetter(analysis, k)
      if (letter && filled[k] !== letter) writeCell(k, letter)
    })
  }

  return {
    status,
    board,
    analysis,
    byId,
    filled,
    pencil,
    checked,
    flash,
    solved,
    syncError,
    writeCell,
    checkKeys,
    revealKeys,
  }
}
