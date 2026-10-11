import { useEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { supabase } from './supabaseClient'
import { Message, NotFound } from './pages/Message'
import InviteButton from './InviteButton'
import PlayerBadge, { PlayerChips, usePlayers } from './PlayerBadge'
import SolvedOverlay from './SolvedOverlay'
import SessionMenu from './SessionMenu'
import { useStartSession } from './sessions'
import { analyzeBoard, cellKey, expectedLetter, getCellInfo, isSolved, layoutClues, normalizeLetter } from './boardRender'

// Unit screen vectors (x right, y down) for mapping the arrow glyphs.
const VEC = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }

// Where each arrow starts: the midpoint of the border between the clue cell
// and the first answer cell, relative to the clue cell's padding box. The
// ±1px lands between the two cells' 1px borders.
const BORDER_POINT = {
  up: ['50%', '-1px'],
  down: ['50%', '100% + 1px'],
  left: ['-1px', '50%'],
  right: ['100% + 1px', '50%'],
}

// In a split clue cell the tail slides along the border to line up with its
// own half (see layoutClues in boardRender.js; slot 0 = top / left half).
// Stacked halves only move side-pointing arrows (y = 25%/75%); up/down arrows
// stay centred since layoutClues puts them in the half next to their edge.
// Side-by-side halves (two arrows on the same top/bottom edge) move x instead.
function borderPoint(entry, slot, orientation) {
  const [x, y] = BORDER_POINT[entry]
  const along = slot === 0 ? '25%' : '75%'
  if (orientation === 'stacked' && (entry === 'left' || entry === 'right')) return [x, along]
  if (orientation === 'side') return [along, y]
  return [x, y]
}

// Clue arrows are drawn once in canonical form and mapped onto the real
// direction with a linear transform, so straight and bent arrows share one
// look (2px shaft, 7x10 head). Straight: drawn pointing down; the y axis
// maps to entry. Bent (path turns after its first cell): drawn entering
// downward then turning left; the x axis maps to -turn and y to entry.
// Both shapes start at their tail point (ORIGIN), which is pinned to the
// border and used as the transform origin, so the arrow starts on the
// border and runs into the first answer cell rather than sitting in the clue.
function Arrow({ entry, turn, slot, orientation }) {
  const [ex, ey] = VEC[entry]
  const matrix = turn
    ? [-VEC[turn][0], -VEC[turn][1], ex, ey]
    : [ey, -ex, ex, ey]
  const [ox, oy] = turn ? [10.5, 0] : [6, 0]
  const [bx, by] = borderPoint(entry, slot, orientation)
  return (
    <svg
      width={12}
      height={12}
      viewBox="0 0 12 12"
      style={{
        position: 'absolute', zIndex: 1, pointerEvents: 'none',
        left: `calc(${bx} - ${ox}px)`, top: `calc(${by} - ${oy}px)`,
        transformOrigin: `${ox}px ${oy}px`, transform: `matrix(${matrix.join(', ')}, 0, 0)`,
      }}
    >
      {turn ? (
        <>
          <path d="M10.5 0 V7 H7" fill="none" stroke="#1a1a1a" strokeWidth={2} />
          <polygon points="0,7 7,2 7,12" fill="#1a1a1a" />
        </>
      ) : (
        <>
          <path d="M6 0 V5" fill="none" stroke="#1a1a1a" strokeWidth={2} />
          <polygon points="6,12 1,5 11,5" fill="#1a1a1a" />
        </>
      )}
    </svg>
  )
}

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

const BORDER = '1px solid #1a1a1a'
const COLORS = { path: '#FFF3B0', active: '#FFD54F', clue: '#E4EDF2', clueActive: '#C3D9E6', wrong: '#F6B8B8', right: '#B8E6B8' }

const TOOL_BUTTON = { fontSize: 14, padding: '4px 10px', borderRadius: 6, border: '1px solid #1a1a1a', cursor: 'pointer', color: '#1a1a1a' }

export default function SessionPage() {
  const { boardId, sessionId } = useParams()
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
  const { start: playAgain, starting: playingAgain, failed: playAgainFailed } = useStartSession(boardId)
  const inputRef = useRef(null)
  const { name: myName, others, rename, notice } = usePlayers(sessionId)

  useEffect(() => {
    let cancelled = false
    setStatus('loading')
    setBoard(null)
    setFilled({})
    setPencil({})
    setPencilMode(false)
    setChecked({})
    setFlash({})
    setMenu(null)
    setActive(null)
    setCompletedAt(null)
    setDismissed(false)

    Promise.all([
      supabase.from('boards').select('*').eq('id', boardId).maybeSingle(),
      supabase.from('solver_sessions').select('*').eq('id', sessionId).maybeSingle(),
    ]).then(([boardRes, sessionRes]) => {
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

    const channel = supabase
      .channel(`session-${sessionId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'solver_sessions', filter: `id=eq.${sessionId}` },
        (payload) => {
          setFilled(payload.new.filled_cells)
          setPencil(payload.new.pencil_cells ?? {})
          setChecked(payload.new.checked_cells ?? {})
          setCompletedAt(payload.new.completed_at)
        })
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
    if (needsStamp) supabase.rpc('mark_completed', { p_session_id: sessionId }).then(() => {})
  }, [needsStamp, sessionId])

  // Drops the marks this client still owes a clear for (also run on unmount so none are left behind).
  const clearWrong = () => {
    clearTimeout(wrongTimer.current)
    const keys = [...pendingWrong.current]
    pendingWrong.current.clear()
    if (!keys.length) return
    setChecked((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !keys.includes(k))))
    supabase.rpc('set_checked_cells', { p_session_id: sessionId, p_keys: [], p_scope: keys })
      .then(({ error }) => error && console.error('set_checked_cells failed', error))
  }
  const clearWrongRef = useRef(clearWrong)
  clearWrongRef.current = clearWrong
  useEffect(() => () => {
    clearTimeout(flashTimer.current)
    clearWrongRef.current()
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
    return <NotFound message="Session not found." action={{ to: `/b/${boardId}`, label: 'Start a new session on this puzzle' }} />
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
      supabase.rpc('set_pencil_cell', { p_session_id: sessionId, p_key: key, p_letter: letter })
        .then(({ error }) => error && console.error('set_pencil_cell failed', error))
      return
    }
    // A pen write (or clear) replaces any pencil letter, as set_cell does server-side.
    setPencil(({ [key]: _p, ...rest }) => rest)
    setChecked(({ [key]: _c, ...rest }) => rest)
    // Per-cell write via set_cell (atomic jsonb merge) so concurrent typing in
    // different cells can't clobber each other. An empty letter clears the key.
    setFilled(({ [key]: _prev, ...rest }) => (letter ? { ...rest, [key]: letter } : rest))
    // .then() is required: rpc() is a lazy builder and sends nothing until then'd.
    supabase.rpc('set_cell', { p_session_id: sessionId, p_key: key, p_letter: letter })
      .then(({ error }) => error && console.error('set_cell failed', error))
  }

  // Keys the Check/Reveal menus act on: the cursor cell or the whole active word.
  const scopeKeys = (scope) => {
    if (!activePlacement) return []
    return scope === 'cell' ? [keyAt(activePlacement, active.i)] : activePlacement.path.map((_, i) => keyAt(activePlacement, i))
  }

  // Marks the pen letters in scope that differ from the answer; empty cells and
  // pencil letters are skipped. Re-checking replaces the marks within the scope.
  const checkScope = (scope) => {
    const keys = scopeKeys(scope)
    const wrong = keys.filter((k) => filled[k] && filled[k] !== expectedLetter(analysis, k))
    setChecked((prev) => {
      const next = { ...prev }
      keys.forEach((k) => delete next[k])
      wrong.forEach((k) => { next[k] = true })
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
    supabase.rpc('set_checked_cells', { p_session_id: sessionId, p_keys: wrong, p_scope: keys })
      .then(({ error }) => error && console.error('set_checked_cells failed', error))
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

  const cellSize = `calc(100cqw / ${cols})`

  return (
    <div style={{ minHeight: '100dvh', boxSizing: 'border-box', padding: 8, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
      <div style={{ position: 'relative', display: 'flex', gap: 8, alignItems: 'center' }} dir="rtl">
        <PlayerBadge name={myName} onRename={rename} />
        <button
          type="button"
          onMouseDown={keepFocus}
          onClick={() => { setPencilMode((m) => !m); focusInput() }}
          disabled={solved}
          aria-pressed={pencilMode}
          title="Pencil mode (Alt+P)"
          style={{ fontSize: 14, padding: '4px 10px', borderRadius: 6, border: '1px solid #1a1a1a', cursor: 'pointer', background: pencilMode ? COLORS.active : '#fff', color: '#1a1a1a' }}
        >
          ✎ עיפרון
        </button>
        {[['check', 'בדיקה'], ['reveal', 'חשיפה']].map(([name, label]) => (
          <button
            key={name}
            type="button"
            onMouseDown={keepFocus}
            onClick={() => setMenu((m) => (m === name ? null : name))}
            disabled={solved || !activePlacement}
            aria-expanded={menu === name || menu?.reveal != null && name === 'reveal'}
            style={{ ...TOOL_BUTTON, background: '#fff' }}
          >
            {label}
          </button>
        ))}
        <InviteButton title={board.title} />
        <SessionMenu boardId={boardId} solved={solved} />
        {menu && !solved && activePlacement && (
          <div
            role="menu"
            style={{ position: 'absolute', top: '100%', insetInlineStart: 0, marginTop: 4, zIndex: 5, display: 'flex', gap: 6, alignItems: 'center', padding: 6, background: '#fff', border: '1px solid #1a1a1a', borderRadius: 6, fontSize: 14 }}
          >
            {menu === 'check' && (
              <>
                <button type="button" onMouseDown={keepFocus} onClick={() => checkScope('cell')} style={TOOL_BUTTON}>תא</button>
                <button type="button" onMouseDown={keepFocus} onClick={() => checkScope('word')} style={TOOL_BUTTON}>מילה</button>
              </>
            )}
            {menu === 'reveal' && (
              <>
                <button type="button" onMouseDown={keepFocus} onClick={() => setMenu({ reveal: 'cell' })} style={TOOL_BUTTON}>תא</button>
                <button type="button" onMouseDown={keepFocus} onClick={() => setMenu({ reveal: 'word' })} style={TOOL_BUTTON}>מילה</button>
              </>
            )}
            {menu.reveal && (
              <>
                <span>לחשוף {menu.reveal === 'cell' ? 'את התא' : 'את המילה'}?</span>
                <button type="button" onMouseDown={keepFocus} onClick={() => revealScope(menu.reveal)} style={{ ...TOOL_BUTTON, background: COLORS.active }}>חשוף</button>
                <button type="button" onMouseDown={keepFocus} onClick={() => setMenu(null)} style={{ ...TOOL_BUTTON, background: '#fff' }}>ביטול</button>
              </>
            )}
          </div>
        )}
      </div>
      {notice && <p dir="rtl" role="status" style={{ margin: 0, fontSize: 14 }}>{notice}</p>}
      <PlayerChips others={others} />
      {solved && dismissed && <p dir="rtl" style={{ margin: 0, fontWeight: 700 }}>פתרתם! ✓</p>}
      <div style={{ position: 'relative', width: 'min(100%, 560px)', containerType: 'inline-size', touchAction: 'manipulation', userSelect: 'none', WebkitUserSelect: 'none', WebkitTapHighlightColor: 'transparent' }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
            direction: 'rtl',
            borderTop: BORDER,
            borderRight: BORDER,
          }}
        >
          {Array.from({ length: rows }).map((_, r) =>
            Array.from({ length: cols }).map((_, c) => {
              const info = getCellInfo(board, analysis, r, c, { rtl: true })
              const key = `${r}-${c}`
              // Each cell draws its own left/bottom border; the grid supplies top/right.
              const base = { aspectRatio: '1', minWidth: 0, boxSizing: 'border-box', borderLeft: BORDER, borderBottom: BORDER }

              if (info.type === 'block') {
                return <div key={key} style={{ ...base, background: '#111' }} />
              }

              if (info.type === 'clue') {
                const { orientation, clues } = layoutClues(info.clues)
                const split = orientation !== 'single'
                const side = orientation === 'side'
                return (
                  <div
                    key={key}
                    // ltr so halves are ordered left-to-right as layoutClues returns them
                    style={{ ...base, background: COLORS.clue, color: '#1a1a1a', position: 'relative', display: 'flex', flexDirection: side ? 'row' : 'column', direction: 'ltr' }}
                  >
                    {clues.map((clue, i) => (
                      <div
                        key={clue.placement.id}
                        onMouseDown={keepFocus}
                        onClick={() => selectPlacement(clue.placement)}
                        style={{
                          flex: 1, minWidth: 0, minHeight: 0, boxSizing: 'border-box', cursor: 'pointer',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          direction: 'rtl',
                          background: active?.pid === clue.placement.id ? COLORS.clueActive : undefined,
                          fontSize: `max(7px, calc(${cellSize} * ${split ? 0.17 : 0.22}))`, lineHeight: split ? 1 : undefined, textAlign: 'center', overflow: 'hidden',
                          padding: split ? 1 : 3,
                          [side ? 'borderLeft' : 'borderTop']: i > 0 ? BORDER : undefined,
                        }}
                      >
                        {clue.placement.snapshot.clue}
                      </div>
                    ))}
                    {clues.map((clue, i) => (
                      <Arrow key={clue.placement.id} entry={clue.arrowDirection} turn={clue.turnDirection} slot={i} orientation={orientation} />
                    ))}
                  </div>
                )
              }

              if (info.type === 'answer') {
                const cellId = cellKey(r, c)
                const isCursor = activeCell && activeCell.r === r && activeCell.c === c
                return (
                  <div
                    key={key}
                    onMouseDown={keepFocus}
                    onClick={() => selectCell(r, c)}
                    style={{
                      ...base, cursor: 'pointer', position: 'relative',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      // A wrong mark wins over the cursor colour (Check on the cursor cell would
                      // otherwise be invisible); the cursor keeps an outline instead.
                      background: checked[cellId] ? COLORS.wrong : flash[cellId] ? COLORS.right : isCursor ? COLORS.active : activePathKeys.has(cellId) ? COLORS.path : '#fff',
                      boxShadow: isCursor && (checked[cellId] || flash[cellId]) ? `inset 0 0 0 3px ${COLORS.active}` : undefined,
                      fontSize: `calc(${cellSize} * 0.5)`,
                    }}
                  >
                    {filled[cellId] || (pencil[cellId] && (
                      <span style={{ position: 'absolute', left: '6%', bottom: '2%', fontSize: '0.36em', lineHeight: 1, color: '#7a7a7a', fontWeight: 300, transform: 'rotate(-8deg)' }}>
                        {pencil[cellId]}
                      </span>
                    ))}
                  </div>
                )
              }

              return <div key={key} style={base} />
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
          style={{
            position: 'absolute', opacity: 0, border: 0, padding: 0, margin: 0, background: 'transparent',
            fontSize: 16, caretColor: 'transparent', pointerEvents: 'none',
            right: activeCell ? `${(activeCell.c / cols) * 100}%` : 0,
            top: activeCell ? `${(activeCell.r / rows) * 100}%` : 0,
            width: `${100 / cols}%`, height: `${100 / rows}%`,
          }}
        />
      </div>
      {solved && !dismissed && (
        <SolvedOverlay onViewGrid={() => setDismissed(true)} onPlayAgain={playAgain} playingAgain={playingAgain} playAgainFailed={playAgainFailed} />
      )}
    </div>
  )
}
