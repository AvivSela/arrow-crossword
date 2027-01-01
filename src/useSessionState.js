// @ts-check
import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './supabaseClient'
import { analyzeBoard, expectedLetter, isSolved } from './boardRender'
import { flashKeys } from './flashKeys'
import { readSession, useSessionWriter } from './useSessionWriter'

/** @import { RealtimeChannel } from '@supabase/supabase-js' */
/** @import { Analysis, Board } from './types.js' */
/** @import { State } from './solverState.js' */
/** @import { SessionWriter } from './useSessionWriter.js' */

/** @typedef {'loading' | 'ready' | 'no-board' | 'no-session' | 'error'} SessionLoadStatus */
/** @typedef {ReturnType<typeof setTimeout> | null} Timer */

// Shows the green "right" flash on `keys` for 4 seconds; a later flash replaces an earlier one.
/**
 * @param {(flash: Record<string, boolean>) => void} setFlash
 * @param {import('react').RefObject<Timer>} timer
 * @param {string[]} keys
 */
function flashRight(setFlash, timer, keys) {
  // clearTimeout takes null too, though its type does not say so.
  clearTimeout(/** @type {number} */ (timer.current))
  setFlash(Object.fromEntries(keys.map((k) => [k, true])))
  timer.current = setTimeout(() => setFlash({}), 4000)
}

// `retry` reads again in place, so the writer keeps the letters it still holds.
/** @param {string} boardId @param {string} sessionId @param {SessionWriter} writer */
function useSessionLoad(boardId, sessionId, writer) {
  const [board, setBoard] = useState(/** @type {Board | null} */ (null))
  /** @type {[string | undefined, (title: string) => void]} */
  const [title, setTitle] = useState()
  const [status, setStatus] = useState(/** @type {SessionLoadStatus} */ ('loading'))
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
        // "Game not found" starts a new game on this board and remembers its title.
        setTitle(boardRes.data.title)
        // A session only exists on its own board; a mismatched URL is "not found".
        if (!sessionRes.data || sessionRes.data.board_id !== boardId) return setStatus('no-session')
        // A published row: every placement has its snapshot.
        setBoard(/** @type {Board} */ (boardRes.data))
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

  return { status, board, title, openedFinished, retry }
}

// Keeps the board and session in sync over Realtime Broadcast; the session writer makes the writes.
export function useSessionState(/** @type {string} */ boardId, /** @type {string} */ sessionId) {
  // `pencil_cells` are tentative letters, shared across the session; a cell holds pen or pencil, never both.
  const { writer, snapshot } = useSessionWriter(sessionId)
  // The writer gives every map (`unloaded`, `complete`), though State marks some optional.
  const { filled_cells: filled, pencil_cells: pencil } = /** @type {Required<State>} */ (snapshot.cells)
  // Cells a player checked and found wrong, shared across the session; cleared by typing over them.
  const { checked_cells: checked } = /** @type {Required<State>} */ (snapshot.cells)
  // Cells a Check just found correct; a momentary flash, broadcast to the session but never stored.
  const [flash, setFlash] = useState(/** @type {Record<string, boolean>} */ ({}))
  const flashTimer = useRef(/** @type {Timer} */ (null))
  // Another player just revealed letters.
  const [revealed, setRevealed] = useState(false)
  const revealedTimer = useRef(/** @type {Timer} */ (null))
  // Reveals lock the cell for every player, and a game with one finishes as "complete".
  // A revealed cell always holds a letter: only another reveal changes it.
  const { revealed_cells: revealedCells } = /** @type {Required<State>} */ (snapshot.cells)
  // Cells this client revealed that the others have not been told about yet.
  const untold = useRef(/** @type {Set<string>} */ (new Set()))
  const channelRef = useRef(/** @type {RealtimeChannel | null} */ (null))
  const { status, board, title, openedFinished, retry } = useSessionLoad(boardId, sessionId, writer)

  useEffect(() => {
    const channel = supabase
      .channel(`session-${sessionId}`)
      // Sent by the database on every change to the row. It is only a signal: the state is read from the database.
      .on('broadcast', { event: 'state' }, () => writer.refresh())
      // The green flash is not stored: the checking client broadcasts it so everyone sees the result.
      .on('broadcast', { event: 'flash' }, ({ payload }) => flashRight(setFlash, flashTimer, flashKeys(payload)))
      // Another player revealed letters. The payload is not read, so there is nothing to validate.
      .on('broadcast', { event: 'reveal' }, () => {
        clearTimeout(/** @type {number} */ (revealedTimer.current))
        setRevealed(true)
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
      clearTimeout(/** @type {number} */ (flashTimer.current))
      clearTimeout(/** @type {number} */ (revealedTimer.current))
    },
    []
  )

  // A revealed letter is locked, whatever asks to write over it.
  /** @param {string} key @param {string} letter */
  const writeCell = (key, letter, asPencil = false, local = false) => {
    if (solved || revealedCells[key]) return
    writer.writeLetter(key, letter, asPencil, local)
  }

  // Judges pen letters only; letters that failed to save are skipped, as friends can't see them.
  // `skipped` counts those, and `firstWrong` follows the order of `all`.
  const checkKeys = (/** @type {string[]} */ all) => {
    const keys = writer.checkable(all)
    const judged = keys.filter((k) => filled[k])
    const wrong = judged.filter((k) => filled[k] !== expectedLetter(/** @type {Analysis} */ (analysis), k))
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

  const revealKeys = (/** @type {string[]} */ keys) => {
    const changed = keys
      .map((k) => /** @type {const} */ ([k, expectedLetter(/** @type {Analysis} */ (analysis), k)]))
      .filter(([k, letter]) => letter && filled[k] !== letter)
    changed.forEach(([k, letter]) => {
      if (solved) return
      untold.current.add(k)
      // The filter above dropped the nulls.
      writer.revealLetter(k, /** @type {string} */ (letter))
    })
  }

  // The others are told once a revealed letter is saved: before that there is nothing for them to see.
  useEffect(() => {
    const keys = [...untold.current]
    const unsaved = writer.unsaved(keys)
    const saved = keys.filter((k) => !unsaved.includes(k))
    if (!saved.length) return
    // A rejected write leaves the queue too, but not the letter.
    const landed = saved.some((k) => filled[k] === expectedLetter(/** @type {Analysis} */ (analysis), k))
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
    title,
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
    usedReveal: Object.keys(revealedCells).length > 0,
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

/** @typedef {ReturnType<typeof useSessionState>} SessionState */
