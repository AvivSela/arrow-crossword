import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './supabaseClient'
import { analyzeBoard, expectedLetter, isSolved } from './boardRender'
import { readSession, useSessionWriter } from './useSessionWriter'

// Shows the green "right" flash on `keys` for a second; a later flash replaces an earlier one.
function flashRight(setFlash, timer, keys) {
  clearTimeout(timer.current)
  setFlash(Object.fromEntries(keys.map((k) => [k, true])))
  timer.current = setTimeout(() => setFlash({}), 1000)
}

// The first read of the board and the session row. `retry` reads again in place: a reload would drop the letters the
// writer still holds.
function useSessionLoad(boardId, sessionId, writer) {
  const [board, setBoard] = useState(null)
  const [status, setStatus] = useState('loading')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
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
        writer.receive(sessionRes.data)
        // The network answered, so unsaved writes need not wait out their backoff.
        writer.kick()
        setStatus('ready')
      })
      .catch(() => !cancelled && setStatus('error'))
    return () => {
      cancelled = true
    }
  }, [boardId, sessionId, writer, attempt])

  // The row is gone (expired) while the page is open: writes to it would be silently ignored.
  const lose = useCallback(() => setStatus('no-session'), [])

  const retry = () => {
    setStatus('loading')
    setAttempt((n) => n + 1)
  }

  return { status, board, retry, lose }
}

// Loads the board and session row and keeps them in sync over Realtime Broadcast. Letters and the completion
// stamp are written by the session writer, which queues and retries them; so are the check marks (set_checked_cells).
// `status` is 'loading' | 'ready' | 'no-board' | 'no-session' | 'error'.
export function useSessionState(boardId, sessionId) {
  // The server state with unsaved letters on top. `pencil_cells` are tentative letters, shared across the
  // session; a cell holds a pen or a pencil letter, never both.
  const { writer, snapshot } = useSessionWriter(sessionId)
  const { filled_cells: filled, pencil_cells: pencil } = snapshot.cells
  // Cells a player checked and found wrong, shared across the session; cleared by typing over them.
  const { checked_cells: checked } = snapshot.cells
  // Cells a Check just found correct; a momentary flash, broadcast to the session but never stored.
  const [flash, setFlash] = useState({})
  const flashTimer = useRef(null)
  const channelRef = useRef(null)
  // Wrong marks fade after a few seconds: the checking client clears them for everyone.
  const wrongTimer = useRef(null)
  const pendingWrong = useRef(new Set())
  const { status, board, retry, lose } = useSessionLoad(boardId, sessionId, writer)

  useEffect(() => {
    let cancelled = false

    // Shows a session state, from a read or from the database's broadcast.
    const applyState = (state) => {
      if (cancelled) return
      writer.receive(state)
    }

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
          ({ data, error }) => {
            if (cancelled) return
            if (!error && !data) return lose()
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
  }, [boardId, sessionId, writer, lose])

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

  // Drops the marks this client still owes a clear for (also run on unmount so none are left behind).
  const clearWrong = () => {
    clearTimeout(wrongTimer.current)
    const keys = [...pendingWrong.current]
    pendingWrong.current.clear()
    if (!keys.length) return
    writer.check(keys, [])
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
    writer.writeLetter(key, letter, asPencil)
  }

  // Marks the pen letters in `all` that differ from the answer; empty cells and pencil letters are skipped.
  // Letters that failed to save are skipped too: friends can't see them. Re-checking replaces the marks in scope.
  const checkKeys = (all) => {
    const keys = writer.checkable(all)
    const wrong = keys.filter((k) => filled[k] && filled[k] !== expectedLetter(analysis, k))
    // A correct letter still on its way to the server is not flashed: friends would see an empty cell.
    const unsaved = writer.unsaved(keys)
    const right = keys.filter((k) => filled[k] && filled[k] === expectedLetter(analysis, k) && !unsaved.includes(k))
    flashRight(setFlash, flashTimer, right)
    if (right.length) channelRef.current?.send({ type: 'broadcast', event: 'flash', payload: { keys: right } })
    keys.forEach((k) => pendingWrong.current.delete(k))
    wrong.forEach((k) => pendingWrong.current.add(k))
    clearTimeout(wrongTimer.current)
    if (pendingWrong.current.size) wrongTimer.current = setTimeout(clearWrong, 3000)
    writer.check(keys, wrong)
  }

  const revealKeys = (keys) => {
    keys.forEach((k) => {
      const letter = expectedLetter(analysis, k)
      if (letter && filled[k] !== letter) writeCell(k, letter)
    })
  }

  return {
    status,
    retry,
    board,
    analysis,
    byId,
    filled,
    pencil,
    checked,
    flash,
    solved,
    warning: snapshot.warning,
    throttled: snapshot.throttled,
    pendingCells: snapshot.pendingCells,
    notices: snapshot.notices,
    dismissNotice: writer.dismiss,
    writeCell,
    checkKeys,
    revealKeys,
  }
}
