import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './supabaseClient'
import { analyzeBoard, expectedLetter, isSolved } from './boardRender'
import { flashKeys } from './flashKeys'
import { readSession, useSessionWriter } from './useSessionWriter'
import { loadReveals, saveReveals, touchReveals } from './reveals'

// Shows the green "right" flash on `keys` for 4 seconds; a later flash replaces an earlier one.
function flashRight(setFlash, timer, keys) {
  clearTimeout(timer.current)
  setFlash(Object.fromEntries(keys.map((k) => [k, true])))
  timer.current = setTimeout(() => setFlash({}), 4000)
}

// The first read of the board and the session row. `retry` reads again in place: a reload would drop the letters the
// writer still holds.
function useSessionLoad(boardId, sessionId, writer) {
  const [board, setBoard] = useState(null)
  const [status, setStatus] = useState('loading')
  const [attempt, setAttempt] = useState(0)
  // The game was finished before this visit, so the page does not celebrate it again.
  const [openedFinished, setOpenedFinished] = useState(false)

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
        setOpenedFinished(!!sessionRes.data.completed_at)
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

  const retry = () => {
    setStatus('loading')
    setAttempt((n) => n + 1)
  }

  return { status, board, openedFinished, retry }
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
  // Another player just revealed letters.
  const [revealed, setRevealed] = useState(false)
  const revealedTimer = useRef(null)
  // What this browser knows about reveals, for the cell marks and the finish message: the cells revealed here,
  // null while nothing was revealed. Kept across reloads, a cell of one's own once its letter is saved.
  const [reveals, setReveals] = useState(() => loadReveals(sessionId))
  // Cells revealed here whose letter may still be on its way to the server.
  const unstored = useRef(new Set())
  // Cells this client revealed that the others have not been told about yet.
  const untold = useRef(new Set())
  const channelRef = useRef(null)
  const { status, board, openedFinished, retry } = useSessionLoad(boardId, sessionId, writer)

  useEffect(() => {
    const channel = supabase
      .channel(`session-${sessionId}`)
      // Sent by the database on every change to the row. It is only a signal: the state is read from the database.
      .on('broadcast', { event: 'state' }, () => writer.refresh())
      // The green flash is not stored: the checking client broadcasts it so everyone sees the result.
      .on('broadcast', { event: 'flash' }, ({ payload }) => flashRight(setFlash, flashTimer, flashKeys(payload)))
      // Another player revealed letters. The payload is not read, so there is nothing to validate.
      .on('broadcast', { event: 'reveal' }, () => {
        clearTimeout(revealedTimer.current)
        setRevealed(true)
        setReveals((prev) => prev ?? new Set())
        saveReveals(sessionId)
        revealedTimer.current = setTimeout(() => setRevealed(false), 4000)
      })
      // Broadcasts are not replayed, so every join (the first and each rejoin) reads what it may have missed.
      // The network is probably back, so unsaved writes are retried now.
      .subscribe((state) => {
        if (state !== 'SUBSCRIBED') return
        writer.refresh()
        writer.kick()
      })
    channelRef.current = channel

    return () => {
      channelRef.current = null
      supabase.removeChannel(channel)
    }
  }, [sessionId, writer])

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

  useEffect(
    () => () => {
      clearTimeout(flashTimer.current)
      clearTimeout(revealedTimer.current)
    },
    []
  )

  // A cell shows its reveal mark only with the right letter. A friend may still type over it.
  const revealedCells = Object.fromEntries(
    [...((analysis && reveals) || [])].filter((k) => filled[k] === expectedLetter(analysis, k)).map((k) => [k, true])
  )

  // A revealed letter is locked, whatever asks to write over it.
  const writeCell = (key, letter, asPencil = false, local = false) => {
    if (solved || revealedCells[key]) return
    writer.writeLetter(key, letter, asPencil, local)
  }

  // Marks the pen letters in `all` that differ from the answer; empty cells and pencil letters are skipped.
  // Letters that failed to save are skipped too: friends can't see them. Re-checking replaces the marks in scope.
  // A mark stays until its letter changes. Returns how many letters were right, wrong and skipped as not saved, the
  // cells skipped as pencil, and the first wrong cell in the order of `all`.
  const checkKeys = (all) => {
    const keys = writer.checkable(all)
    const judged = keys.filter((k) => filled[k])
    const wrong = judged.filter((k) => filled[k] !== expectedLetter(analysis, k))
    // A correct letter still on its way to the server is not flashed: friends would see an empty cell.
    const unsaved = writer.unsaved(keys)
    const right = judged.filter((k) => !wrong.includes(k) && !unsaved.includes(k))
    flashRight(setFlash, flashTimer, right)
    if (right.length) channelRef.current?.send({ type: 'broadcast', event: 'flash', payload: { keys: right } })
    writer.check(keys, wrong)
    const skipped = all.filter((k) => filled[k]).length - judged.length
    const penciled = all.filter((k) => pencil[k])
    return { right: judged.length - wrong.length, wrong: wrong.length, skipped, penciled, firstWrong: wrong[0] }
  }

  const revealKeys = (keys) => {
    const changed = keys
      .map((k) => [k, expectedLetter(analysis, k)])
      .filter(([k, letter]) => letter && filled[k] !== letter)
    if (!solved && changed.length) {
      const cells = changed.map(([k]) => k)
      cells.forEach((k) => unstored.current.add(k))
      setReveals((prev) => new Set([...(prev ?? []), ...cells]))
    }
    changed.forEach(([k, letter]) => {
      untold.current.add(k)
      writeCell(k, letter)
    })
  }

  // Not before the session has loaded: a link to a deleted one must not keep its entry.
  useEffect(() => {
    if (status === 'ready') touchReveals(sessionId)
  }, [status, sessionId])

  // A revealed cell is stored once its letter is saved: a letter lost on the way leaves no mark behind.
  useEffect(() => {
    const keys = [...unstored.current]
    const unsaved = writer.unsaved(keys)
    const saved = keys.filter((k) => !unsaved.includes(k))
    saved.forEach((k) => unstored.current.delete(k))
    // A rejected write leaves the queue too, but not the letter.
    const landed = saved.filter((k) => filled[k] === expectedLetter(analysis, k))
    if (landed.length) saveReveals(sessionId, landed)
  }, [snapshot, filled, analysis, writer, sessionId])

  // The others are told once a revealed letter is saved: before that there is nothing for them to see.
  useEffect(() => {
    const keys = [...untold.current]
    const unsaved = writer.unsaved(keys)
    const saved = keys.filter((k) => !unsaved.includes(k))
    if (!saved.length) return
    // A rejected write leaves the queue too, but not the letter.
    const landed = saved.some((k) => filled[k] === expectedLetter(analysis, k))
    saved.forEach((k) => untold.current.delete(k))
    if (!landed) return
    untold.current.clear()
    channelRef.current?.send({ type: 'broadcast', event: 'reveal', payload: {} })
  }, [snapshot, filled, analysis, writer])

  // Never on a wrong letter. A cell still empty here flashes: the read of a friend's letter may trail their flash.
  const right = Object.keys(flash).filter((k) => analysis && (!filled[k] || filled[k] === expectedLetter(analysis, k)))

  // Marks are stored by cell, so one that raced a friend's letter can sit on a right or empty cell: not shown.
  const marked = Object.keys(checked).filter((k) => analysis && filled[k] && filled[k] !== expectedLetter(analysis, k))

  return {
    // A row that expired under an open page is not found: writes to it would be silently ignored.
    status: snapshot.gone ? 'no-session' : status,
    retry,
    board,
    analysis,
    byId,
    filled,
    pencil,
    checked: Object.fromEntries(marked.map((k) => [k, true])),
    flash: Object.fromEntries(right.map((k) => [k, true])),
    solved,
    openedFinished,
    revealed,
    revealedCells,
    usedReveal: reveals !== null,
    warning: snapshot.warning,
    throttled: snapshot.throttled,
    pendingCells: snapshot.pendingCells,
    notices: snapshot.notices,
    lost: snapshot.lost,
    dismissNotice: writer.dismiss,
    writeCell,
    shareLetters: writer.shareLetters,
    checkKeys,
    revealKeys,
  }
}
