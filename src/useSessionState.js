import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './supabaseClient'
import { watchWrite } from './supabaseErrors'
import { analyzeBoard, expectedLetter, isSolved } from './boardRender'
import { readSession, useSessionWriter } from './useSessionWriter'

// Shows the green "right" flash on `keys` for a second; a later flash replaces an earlier one.
function flashRight(setFlash, timer, keys) {
  clearTimeout(timer.current)
  setFlash(Object.fromEntries(keys.map((k) => [k, true])))
  timer.current = setTimeout(() => setFlash({}), 1000)
}

// Loads the board and session row and keeps them in sync over Realtime Broadcast. Letters and the completion
// stamp are written by the session writer, which queues and retries them; check marks (set_checked_cells) are
// still written from here.
// `status` is 'loading' | 'ready' | 'no-board' | 'no-session' | 'error'.
export function useSessionState(boardId, sessionId) {
  const [board, setBoard] = useState(null)
  // The server state with unsaved letters on top. `pencil_cells` are tentative letters, shared across the
  // session; a cell holds a pen or a pencil letter, never both.
  const { writer, snapshot } = useSessionWriter(sessionId)
  const { filled_cells: filled, pencil_cells: pencil } = snapshot.cells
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
  // Set when a Check mark or its clear could not be written; stays until the player closes the notice.
  const [checkFailed, setCheckFailed] = useState(false)
  // The newest check marks shown; a slower read or an older message must not replace them.
  const revision = useRef(0)

  useEffect(() => {
    let cancelled = false
    revision.current = 0

    // Shows a session state, from a read or from the database's broadcast.
    const applyState = (state) => {
      if (cancelled) return
      writer.receive(state)
      if (state.revision < revision.current) return
      revision.current = state.revision
      setChecked(state.checked_cells ?? {})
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
      // A failed read changes nothing: the next message or rejoin brings the state. Either way the network is
      // probably back, so unsaved writes are retried now.
      .subscribe((state) => {
        if (state !== 'SUBSCRIBED') return
        readSession(sessionId).then(
          ({ data }) => {
            if (cancelled) return
            if (data?.board_id === boardId) applyState(data)
            writer.kick()
          },
          () => {}
        )
      })
    channelRef.current = channel

    return () => {
      cancelled = true
      channelRef.current = null
      supabase.removeChannel(channel)
    }
  }, [boardId, sessionId, writer])

  // Cell coordinates, not positional index, so a cell shared by two
  // placements (a crossing) resolves to the same filled_cells entry.
  const analysis = useMemo(() => (board ? analyzeBoard(board) : null), [board])
  const byId = useMemo(() => (board ? new Map(board.placements.map((p) => [p.id, p])) : null), [board])

  // Without the test nothing is stamped. The writer keeps it after this unmounts.
  useEffect(() => {
    if (board) writer.setSolvedTest((cells) => isSolved(board, cells))
  }, [board, writer])
  // Only once the server holds every letter, so all clients agree.
  const solved = !!board && snapshot.solved

  // A check write, sent once: a failure is only reported.
  // watchWrite awaits the lazy rpc() builder, which sends nothing until then'd.
  const writeChecks = (args) =>
    watchWrite('set_checked_cells', supabase.rpc('set_checked_cells', { p_session_id: sessionId, ...args }), () =>
      setCheckFailed(true)
    )

  // Drops the marks this client still owes a clear for (also run on unmount so none are left behind).
  const clearWrong = () => {
    clearTimeout(wrongTimer.current)
    const keys = [...pendingWrong.current]
    pendingWrong.current.clear()
    if (!keys.length) return
    setChecked((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !keys.includes(k))))
    writeChecks({ p_keys: [], p_scope: keys })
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
    // A pen write (or clear) also removes the cell's mark, as set_cell does server-side.
    if (!asPencil) setChecked(({ [key]: _c, ...rest }) => rest)
    writer.writeLetter(key, letter, asPencil)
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
    writeChecks({ p_keys: wrong, p_scope: keys })
  }

  const revealKeys = (keys) => {
    keys.forEach((k) => {
      const letter = expectedLetter(analysis, k)
      if (letter && filled[k] !== letter) writeCell(k, letter)
    })
  }

  // Each kind once, whether the writer or a check raised it.
  const notices =
    checkFailed && !snapshot.notices.includes('checkFailed') ? [...snapshot.notices, 'checkFailed'] : snapshot.notices
  const dismissNotice = (notice) => {
    if (notice === 'checkFailed') setCheckFailed(false)
    writer.dismiss(notice)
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
    warning: snapshot.warning,
    notices,
    dismissNotice,
    writeCell,
    checkKeys,
    revealKeys,
  }
}
