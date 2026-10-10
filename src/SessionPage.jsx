import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { supabase } from './supabaseClient'
import { Message, NotFound } from './pages/Message'
import InviteButton from './InviteButton'
import { analyzeBoard, cellKey, getCellInfo, layoutClues } from './boardRender'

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

export default function SessionPage() {
  const { boardId, sessionId } = useParams()
  const [board, setBoard] = useState(null)
  const [filled, setFilled] = useState({})
  // 'loading' | 'ready' | 'no-board' | 'no-session' | 'error'
  const [status, setStatus] = useState('loading')

  useEffect(() => {
    let cancelled = false
    setStatus('loading')
    setBoard(null)
    setFilled({})

    Promise.all([
      supabase.from('boards').select('*').eq('id', boardId).maybeSingle(),
      supabase.from('solver_sessions').select('board_id, filled_cells').eq('id', sessionId).maybeSingle(),
    ]).then(([boardRes, sessionRes]) => {
      if (cancelled) return
      if (boardRes.error || sessionRes.error) return setStatus('error')
      if (!boardRes.data) return setStatus('no-board')
      // A session only exists on its own board; a mismatched URL is "not found".
      if (!sessionRes.data || sessionRes.data.board_id !== boardId) return setStatus('no-session')
      setBoard(boardRes.data)
      setFilled(sessionRes.data.filled_cells)
      setStatus('ready')
    })

    const channel = supabase
      .channel(`session-${sessionId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'solver_sessions', filter: `id=eq.${sessionId}` },
        (payload) => setFilled(payload.new.filled_cells))
      .subscribe()

    return () => {
      cancelled = true
      supabase.removeChannel(channel)
    }
  }, [boardId, sessionId])

  // Cell coordinates, not positional index, so a cell shared by two
  // placements (a crossing) resolves to the same filled_cells entry.
  const analysis = useMemo(() => (board ? analyzeBoard(board) : null), [board])

  if (status === 'loading') return <Message>Loading…</Message>
  if (status === 'error') return <Message retry>Couldn't load the puzzle.</Message>
  if (status === 'no-board') return <NotFound message="This puzzle isn't available right now." />
  if (status === 'no-session') {
    return <NotFound message="Session not found." action={{ to: `/b/${boardId}`, label: 'Start a new session on this puzzle' }} />
  }

  const handleChange = async (r, c, value) => {
    // Per-cell write via set_cell (atomic jsonb merge) so concurrent typing in
    // different cells can't clobber each other. An empty letter clears the key.
    const key = cellKey(r, c)
    const letter = value.toUpperCase()
    setFilled(({ [key]: _prev, ...rest }) => (letter ? { ...rest, [key]: letter } : rest))
    await supabase.rpc('set_cell', { p_session_id: sessionId, p_key: key, p_letter: letter })
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
      <InviteButton title={board.title} />
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${board.cols}, 40px)`,
          gridTemplateRows: `repeat(${board.rows}, 40px)`,
          direction: 'rtl',
          border: '1px solid #1a1a1a',
        }}
      >
        {Array.from({ length: board.rows }).map((_, r) =>
          Array.from({ length: board.cols }).map((_, c) => {
            const info = getCellInfo(board, analysis, r, c, { rtl: true })
            const key = `${r}-${c}`

            if (info.type === 'block') {
              return <div key={key} style={{ width: 40, height: 40, background: '#111', boxSizing: 'border-box', border: '1px solid #1a1a1a' }} />
            }

            if (info.type === 'clue') {
              const { orientation, clues } = layoutClues(info.clues)
              const split = orientation !== 'single'
              const side = orientation === 'side'
              return (
                <div
                  key={key}
                  // ltr so halves are ordered left-to-right as layoutClues returns them
                  style={{ width: 40, height: 40, background: '#E4EDF2', color: '#1a1a1a', position: 'relative', boxSizing: 'border-box', border: '1px solid #1a1a1a', display: 'flex', flexDirection: side ? 'row' : 'column', direction: 'ltr' }}
                >
                  {clues.map((clue, i) => (
                    <div
                      key={clue.placement.id}
                      style={{
                        flex: 1, minWidth: 0, minHeight: 0, boxSizing: 'border-box',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        direction: 'rtl',
                        fontSize: split ? 7 : 9, lineHeight: split ? 1 : undefined, textAlign: 'center', overflow: 'hidden',
                        padding: split ? 1 : 3,
                        [side ? 'borderLeft' : 'borderTop']: i > 0 ? '1px solid #1a1a1a' : undefined,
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
              return (
                <input
                  key={key}
                  value={filled[cellId] || ''}
                  maxLength={1}
                  style={{ width: 40, height: 40, textAlign: 'center', fontSize: 20, fontFamily: 'inherit', boxSizing: 'border-box', border: '1px solid #1a1a1a', borderRadius: 0, margin: 0, padding: 0 }}
                  onChange={(e) => handleChange(r, c, e.target.value)}
                />
              )
            }

            return <div key={key} style={{ width: 40, height: 40, boxSizing: 'border-box', border: '1px solid #1a1a1a' }} />
          })
        )}
      </div>
    </div>
  )
}
