import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { supabase } from './supabaseClient'
import { Message, NotFound } from './pages/Message'
import InviteButton from './InviteButton'
import PlayerBadge, { PlayerChips } from './PlayerBadge'
import { usePlayers } from './usePlayers'
import SolvedOverlay from './SolvedOverlay'
import SessionMenu from './SessionMenu'
import { useStartSession } from './sessions'
import { watchWrite } from './supabaseErrors'
import {
  analyzeBoard,
  cellKey,
  expectedLetter,
  getCellInfo,
  isSolved,
  layoutClues,
  normalizeLetter,
} from './boardRender'
import { Arrow } from './components/Arrow'
import { fitClues } from './fitClues'
import { cx } from './cx'
import { sectionFor } from './sectionColor'
import './solver.css'

// The hidden input always holds this zero-width sentinel so a soft-keyboard
// Backspace (which Android reports as keydown 229 and never fires on an empty
// input) still shows up as a change to ''.
const SENTINEL = '​'

// Screen direction -> logical (dr, dc). The grid is RTL, so screen-right is c - 1.
const ARROW_KEYS = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, 1],
  ArrowRight: [0, -1],
}

// Keyed on the URL ids so navigating to another session remounts with fresh state.
export default function SessionPage() {
  const { boardId, sessionId } = useParams()
  return <Solver key={`${boardId}:${sessionId}`} boardId={boardId} sessionId={sessionId} />
}

function Solver({ boardId, sessionId }) {
  const [board, setBoard] = useState(null)
  const [filled, setFilled] = useState({})
  // Tentative letters, shared across the session; a cell holds a pen or a pencil letter, never both.
  const [pencil, setPencil] = useState({})
  const [pencilMode, setPencilMode] = useState(false)
  // Cells a player checked and found wrong, shared across the session; cleared by typing over them.
  const [checked, setChecked] = useState({})
  // Cells a Check just found correct; a local, momentary flash (not shared or stored).
  const [flash, setFlash] = useState({})
  const flashTimer = useRef(null)
  // Wrong marks fade after a few seconds: the checking client clears them for everyone.
  const wrongTimer = useRef(null)
  const pendingWrong = useRef(new Set())
  // Open toolbar menu: null | 'check' | 'reveal' | { reveal: 'cell' | 'word' } (awaiting confirm)
  const [menu, setMenu] = useState(null)
  // 'loading' | 'ready' | 'no-board' | 'no-session' | 'error'
  const [status, setStatus] = useState('loading')
  // The cursor: which placement is selected and which index along its path.
  const [active, setActive] = useState(null) // { pid, i }
  const [completedAt, setCompletedAt] = useState(null)
  const [dismissed, setDismissed] = useState(false)
  // Set when a write to the session fails, so the player knows the last change may not have synced.
  const [syncError, setSyncError] = useState(false)
  const { start: playAgain, starting: playingAgain, failed: playAgainFailed } = useStartSession(boardId)
  const inputRef = useRef(null)
  const { name: myName, clientId, others, rename, notice } = usePlayers(sessionId)

  useEffect(() => {
    let cancelled = false

    Promise.all([
      supabase.from('boards').select('*').eq('id', boardId).eq('status', 'published').maybeSingle(),
      supabase.from('solver_sessions').select('*').eq('id', sessionId).maybeSingle(),
    ])
      .then(([boardRes, sessionRes]) => {
        if (cancelled) return
        if (boardRes.error || sessionRes.error) return setStatus('error')
        if (!boardRes.data) return setStatus('no-board')
        // A session only exists on its own board; a mismatched URL is "not found".
        if (!sessionRes.data || sessionRes.data.board_id !== boardId) return setStatus('no-session')
        setBoard(boardRes.data)
        setFilled(sessionRes.data.filled_cells)
        setPencil(sessionRes.data.pencil_cells ?? {})
        setChecked(sessionRes.data.checked_cells ?? {})
        setCompletedAt(sessionRes.data.completed_at)
        setStatus('ready')
      })
      .catch(() => !cancelled && setStatus('error'))

    const channel = supabase
      .channel(`session-${sessionId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'solver_sessions', filter: `id=eq.${sessionId}` },
        (payload) => {
          setFilled(payload.new.filled_cells)
          setPencil(payload.new.pencil_cells ?? {})
          setChecked(payload.new.checked_cells ?? {})
          setCompletedAt(payload.new.completed_at)
        }
      )
      .subscribe()

    return () => {
      cancelled = true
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

  // Drops the marks this client still owes a clear for (also run on unmount so none are left behind).
  const clearWrong = () => {
    clearTimeout(wrongTimer.current)
    const keys = [...pendingWrong.current]
    pendingWrong.current.clear()
    if (!keys.length) return
    setChecked((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !keys.includes(k))))
    watchWrite(
      'set_checked_cells',
      supabase.rpc('set_checked_cells', { p_session_id: sessionId, p_keys: [], p_scope: keys }),
      () => setSyncError(true),
      () => setSyncError(false)
    )
  }
  const clearWrongRef = useRef(clearWrong)
  clearWrongRef.current = clearWrong
  useEffect(
    () => () => {
      clearTimeout(flashTimer.current)
      clearWrongRef.current()
    },
    []
  )

  // Paper behind the loading and not-found screens too, not just .sv-page.
  useLayoutEffect(() => {
    document.body.classList.add('sv-body')
    return () => document.body.classList.remove('sv-body')
  }, [])

  // Solved boards are read-only: drop the keyboard.
  useEffect(() => {
    if (solved) inputRef.current?.blur()
  }, [solved])

  // Window-level so Alt+P works before any cell has focus.
  useEffect(() => {
    if (solved) return
    const onKey = (e) => {
      if (e.altKey && e.code === 'KeyP' && !e.isComposing) {
        e.preventDefault()
        setPencilMode((m) => !m)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [solved])

  if (status === 'loading') return <Message>Loading…</Message>
  if (status === 'error') return <Message retry>Couldn't load the puzzle.</Message>
  if (status === 'no-board') return <NotFound message="This puzzle isn't available right now." />
  if (status === 'no-session') {
    return (
      <NotFound
        message="Session not found."
        action={{ to: `/b/${boardId}`, label: 'Start a new session on this puzzle' }}
      />
    )
  }

  const { rows, cols } = board
  const activePlacement = active ? byId.get(active.pid) : null
  const activeCell = activePlacement ? activePlacement.path[active.i] : null
  const activePathKeys = new Set(activePlacement ? activePlacement.path.map((p) => cellKey(p.r, p.c)) : [])
  const keyAt = (p, i) => cellKey(p.path[i].r, p.path[i].c)

  const focusInput = () => !solved && inputRef.current?.focus()

  const writeCell = (key, letter, asPencil = false) => {
    if (solved) return
    if (asPencil) {
      // A guess never overwrites a committed letter (the server ignores it too).
      if (filled[key]) return
      setPencil(({ [key]: _prev, ...rest }) => (letter ? { ...rest, [key]: letter } : rest))
      watchWrite(
        'set_pencil_cell',
        supabase.rpc('set_pencil_cell', { p_session_id: sessionId, p_key: key, p_letter: letter }),
        () => setSyncError(true),
        () => setSyncError(false)
      )
      return
    }
    // A pen write (or clear) replaces any pencil letter, as set_cell does server-side.
    setPencil(({ [key]: _p, ...rest }) => rest)
    setChecked(({ [key]: _c, ...rest }) => rest)
    // Per-cell write via set_cell (atomic jsonb merge) so concurrent typing in
    // different cells can't clobber each other. An empty letter clears the key.
    setFilled(({ [key]: _prev, ...rest }) => (letter ? { ...rest, [key]: letter } : rest))
    // watchWrite awaits the lazy rpc() builder, which sends nothing until then'd.
    watchWrite(
      'set_cell',
      supabase.rpc('set_cell', { p_session_id: sessionId, p_key: key, p_letter: letter }),
      () => setSyncError(true),
      () => setSyncError(false)
    )
  }

  // Keys the Check/Reveal menus act on: the cursor cell or the whole active word.
  const scopeKeys = (scope) => {
    if (!activePlacement) return []
    return scope === 'cell'
      ? [keyAt(activePlacement, active.i)]
      : activePlacement.path.map((_, i) => keyAt(activePlacement, i))
  }

  // Marks the pen letters in scope that differ from the answer; empty cells and
  // pencil letters are skipped. Re-checking replaces the marks within the scope.
  const checkScope = (scope) => {
    const keys = scopeKeys(scope)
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
    clearTimeout(flashTimer.current)
    setFlash(Object.fromEntries(right.map((k) => [k, true])))
    flashTimer.current = setTimeout(() => setFlash({}), 1000)
    keys.forEach((k) => pendingWrong.current.delete(k))
    wrong.forEach((k) => pendingWrong.current.add(k))
    clearTimeout(wrongTimer.current)
    if (pendingWrong.current.size) wrongTimer.current = setTimeout(clearWrong, 3000)
    watchWrite(
      'set_checked_cells',
      supabase.rpc('set_checked_cells', { p_session_id: sessionId, p_keys: wrong, p_scope: keys }),
      () => setSyncError(true),
      () => setSyncError(false)
    )
    setMenu(null)
    focusInput()
  }

  const revealScope = (scope) => {
    scopeKeys(scope).forEach((k) => {
      const letter = expectedLetter(analysis, k)
      if (letter && filled[k] !== letter) writeCell(k, letter)
    })
    setMenu(null)
    focusInput()
  }

  const selectPlacement = (p) => {
    if (solved) return
    const firstEmpty = p.path.findIndex((_, i) => !filled[keyAt(p, i)])
    setActive({ pid: p.id, i: Math.max(firstEmpty, 0) })
    focusInput()
  }

  // Re-tapping the selected cell flips to the other word through it (crossings).
  const selectCell = (r, c) => {
    if (solved) return
    const entries = analysis.pathCells.get(cellKey(r, c))
    const onCursor = activeCell && activeCell.r === r && activeCell.c === c
    let entry
    if (onCursor && entries.length > 1) {
      const at = entries.findIndex((e) => e.placement.id === active.pid)
      entry = entries[(at + 1) % entries.length]
    } else {
      entry = entries.find((e) => e.placement.id === active?.pid) || entries[0]
    }
    setActive({ pid: entry.placement.id, i: entry.index })
    focusInput()
  }

  const moveBySteps = ([dr, dc]) => {
    if (!activeCell) return
    let { r, c } = activeCell
    for (;;) {
      r += dr
      c += dc
      if (r < 0 || c < 0 || r >= rows || c >= cols) return
      const entries = analysis.pathCells.get(cellKey(r, c))
      if (entries) {
        const entry = entries.find((e) => e.placement.id === active.pid) || entries[0]
        setActive({ pid: entry.placement.id, i: entry.index })
        return
      }
    }
  }

  const jumpWord = (delta) => {
    const list = board.placements
    const at = active ? list.findIndex((p) => p.id === active.pid) : -1
    selectPlacement(list[(at + delta + list.length) % list.length])
  }

  const typeLetters = (letters) => {
    if (!activePlacement) return
    let i = active.i
    for (const letter of letters) {
      writeCell(keyAt(activePlacement, i), letter, pencilMode)
      i = Math.min(i + 1, activePlacement.path.length - 1) // stay on the last cell
    }
    setActive({ pid: active.pid, i })
  }

  const backspace = () => {
    if (!activePlacement) return
    const clear = (key) => writeCell(key, '', !filled[key])
    const here = keyAt(activePlacement, active.i)
    if (filled[here] || pencil[here]) return clear(here)
    if (active.i > 0) {
      clear(keyAt(activePlacement, active.i - 1))
      setActive({ pid: active.pid, i: active.i - 1 })
    }
  }

  const handleInput = (e) => {
    if (solved) return
    if (e.nativeEvent.isComposing) return
    const v = e.target.value
    if (v === '') return backspace() // sentinel deleted (soft keyboard)
    typeLetters([...v].map(normalizeLetter).filter(Boolean))
  }

  const handleKeyDown = (e) => {
    if (solved) return
    if (e.nativeEvent.isComposing) return
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === 'Backspace') {
      e.preventDefault()
      backspace()
    } else if (e.key === 'Tab') {
      e.preventDefault()
      jumpWord(e.shiftKey ? -1 : 1)
    } else if (ARROW_KEYS[e.key]) {
      e.preventDefault()
      moveBySteps(ARROW_KEYS[e.key])
    }
  }

  // Keep taps from stealing focus from the hidden input, which would dismiss
  // the mobile keyboard between cells.
  const keepFocus = (e) => e.preventDefault()

  const section = sectionFor(board)

  return (
    <div
      className={cx('sv-page', solved && 'sv-page--solved')}
      style={{ '--section': section.color, '--section-ink': section.ink, '--title-shadow': section.shadow }}
    >
      {board.title?.trim() && (
        <header className="sv-header">
          <h1 className="sv-title">{board.title}</h1>
        </header>
      )}
      <div className="sv-rule">
        <bdi dir="ltr">
          {rows}×{cols}
        </bdi>
      </div>
      <div className="sv-toolbar" dir="rtl">
        <div className="sv-toolbar-row">
          <PlayerBadge name={myName} clientId={clientId} onRename={rename} />
          <PlayerChips others={others} />
          <InviteButton title={board.title} />
        </div>
        <div className="sv-toolbar-row">
          <button
            type="button"
            onMouseDown={keepFocus}
            onClick={() => {
              setPencilMode((m) => !m)
              focusInput()
            }}
            disabled={solved}
            aria-pressed={pencilMode}
            title="Pencil mode (Alt+P)"
            className="sv-btn"
          >
            ✎ עיפרון
          </button>
          {[
            ['check', 'בדיקה'],
            ['reveal', 'חשיפה'],
          ].map(([name, label]) => (
            <button
              key={name}
              type="button"
              onMouseDown={keepFocus}
              onClick={() => setMenu((m) => (m === name ? null : name))}
              disabled={solved || !activePlacement}
              aria-expanded={menu === name || (menu?.reveal != null && name === 'reveal')}
              className="sv-btn"
            >
              {label}
            </button>
          ))}
          <SessionMenu boardId={boardId} solved={solved} />
        </div>
        {menu && !solved && activePlacement && (
          <div role="menu" className="sv-menu sv-popover">
            {menu === 'check' && (
              <>
                <button type="button" onMouseDown={keepFocus} onClick={() => checkScope('cell')} className="sv-btn">
                  תא
                </button>
                <button type="button" onMouseDown={keepFocus} onClick={() => checkScope('word')} className="sv-btn">
                  מילה
                </button>
              </>
            )}
            {menu === 'reveal' && (
              <>
                <button
                  type="button"
                  onMouseDown={keepFocus}
                  onClick={() => setMenu({ reveal: 'cell' })}
                  className="sv-btn"
                >
                  תא
                </button>
                <button
                  type="button"
                  onMouseDown={keepFocus}
                  onClick={() => setMenu({ reveal: 'word' })}
                  className="sv-btn"
                >
                  מילה
                </button>
              </>
            )}
            {menu.reveal && (
              <>
                <span>לחשוף {menu.reveal === 'cell' ? 'את התא' : 'את המילה'}?</span>
                <button
                  type="button"
                  onMouseDown={keepFocus}
                  onClick={() => revealScope(menu.reveal)}
                  className="sv-btn sv-btn--danger"
                >
                  חשוף
                </button>
                <button type="button" onMouseDown={keepFocus} onClick={() => setMenu(null)} className="sv-btn">
                  ביטול
                </button>
              </>
            )}
          </div>
        )}
      </div>
      {syncError && (
        <p dir="rtl" role="alert" style={{ margin: 0, fontSize: 14 }}>
          לא הצלחנו לשמור את השינוי האחרון. בדקו את החיבור ונסו שוב.
        </p>
      )}
      {notice && (
        <p dir="rtl" role="status" style={{ margin: 0, fontSize: 14 }}>
          {notice}
        </p>
      )}
      {solved && dismissed && (
        <p dir="rtl" style={{ margin: 0, fontWeight: 700 }}>
          פתרתם! ✓
        </p>
      )}
      <div className="sv-cluebar" dir="rtl" aria-live="polite">
        <button
          type="button"
          onMouseDown={keepFocus}
          onClick={() => jumpWord(-1)}
          disabled={solved}
          className="sv-btn sv-cluebar-nav"
          aria-label="החידה הקודמת"
        >
          →
        </button>
        <div className="sv-cluebar-text">
          {activePlacement ? (
            <>
              <span className="sv-cluebar-count">
                {activePlacement.path.filter((_, i) => filled[keyAt(activePlacement, i)]).length}/
                {activePlacement.path.length}
              </span>
              {activePlacement.snapshot.clue}
            </>
          ) : (
            <span className="sv-cluebar-hint">לחצו על משבצת או על הגדרה כדי להתחיל</span>
          )}
        </div>
        <button
          type="button"
          onMouseDown={keepFocus}
          onClick={() => jumpWord(1)}
          disabled={solved}
          className="sv-btn sv-cluebar-nav"
          aria-label="החידה הבאה"
        >
          ←
        </button>
      </div>
      <div className="sv-scroll">
        <div className="sv-frame" style={{ '--cols': cols }}>
          <div className="sv-grid" ref={fitClues} style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
            {Array.from({ length: rows }).map((_, r) =>
              Array.from({ length: cols }).map((_, c) => {
                const info = getCellInfo(board, analysis, r, c, { rtl: true })
                const key = `${r}-${c}`

                if (info.type === 'block') return <div key={key} className="sv-cell sv-cell--block" />

                if (info.type === 'clue') {
                  const { orientation, clues } = layoutClues(info.clues)
                  return (
                    <div
                      key={key}
                      className={cx(
                        'sv-cell sv-cell--clue',
                        orientation === 'side' && 'sv-cell--side',
                        orientation === 'stacked' && 'sv-cell--stacked'
                      )}
                    >
                      {clues.map((clue) => (
                        // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- grid cell is mouse-driven; keyboard input goes through the page-level key handler. Q18 revisits.
                        <div
                          key={clue.placement.id}
                          onMouseDown={keepFocus}
                          onClick={() => selectPlacement(clue.placement)}
                          className={cx('sv-clue', active?.pid === clue.placement.id && 'sv-clue--active')}
                        >
                          {clue.placement.snapshot.clue}
                        </div>
                      ))}
                      {clues.map((clue, i) => (
                        <Arrow
                          key={clue.placement.id}
                          entry={clue.arrowDirection}
                          turn={clue.turnDirection}
                          slot={i}
                          orientation={orientation}
                          inset={0.5}
                        />
                      ))}
                    </div>
                  )
                }

                if (info.type === 'answer') {
                  const cellId = cellKey(r, c)
                  const isCursor = activeCell && activeCell.r === r && activeCell.c === c
                  return (
                    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- grid cell is mouse-driven; keyboard input goes through the page-level key handler. Q18 revisits.
                    <div
                      key={key}
                      onMouseDown={keepFocus}
                      onClick={() => selectCell(r, c)}
                      className={cx(
                        'sv-cell sv-cell--answer',
                        activePathKeys.has(cellId) && 'is-word',
                        isCursor && 'is-cursor',
                        flash[cellId] && 'is-right',
                        checked[cellId] && 'is-wrong'
                      )}
                    >
                      {filled[cellId] ? (
                        <span className="sv-letter">{filled[cellId]}</span>
                      ) : (
                        pencil[cellId] && <span className="sv-pencil">{pencil[cellId]}</span>
                      )}
                    </div>
                  )
                }

                return <div key={key} className="sv-cell sv-cell--empty" />
              })
            )}
          </div>
          {/* One hidden input receives all typing; it sits over the cursor cell so
            the browser scrolls it (and the keyboard) into view. 16px+ font stops
            iOS from zooming on focus. */}
          <input
            ref={inputRef}
            value={SENTINEL}
            readOnly={solved}
            onChange={handleInput}
            onKeyDown={handleKeyDown}
            aria-label="Type the answer letter"
            lang="he"
            dir="rtl"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="next"
            className="sv-input"
            style={{
              opacity: 0,
              border: 0,
              padding: 0,
              margin: 0,
              background: 'transparent',
              fontSize: 16,
              caretColor: 'transparent',
              pointerEvents: 'none',
              right: activeCell ? `calc(${activeCell.c} * (var(--cell) + 1px))` : 0,
              top: activeCell ? `calc(${activeCell.r} * (var(--cell) + 1px))` : 0,
            }}
          />
        </div>
      </div>
      {solved && !dismissed && (
        <SolvedOverlay
          onViewGrid={() => setDismissed(true)}
          onPlayAgain={playAgain}
          playingAgain={playingAgain}
          playAgainFailed={playAgainFailed}
        />
      )}
    </div>
  )
}
