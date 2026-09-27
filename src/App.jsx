import { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabaseClient'
import { analyzeBoard, cellKey, getCellInfo } from './boardRender'

// One fixed session row per board for the MVP (solver_sessions.id is uuid).
// Each board needs its own row: filled_cells is keyed by "r,c", so sharing a
// row across boards would leak one board's letters into the other's cells.
// board-1's row: 'b8982108-4d07-4b05-9f2a-77ec7219649f'
const SESSION_ID = 'a2e45f9d-6c12-4144-8c2a-ec7101c46d7a'
const BOARD_ID = 'board-2'

const ARROW_STYLE = {
  up: { top: 1, left: '50%', transform: 'translateX(-50%)', borderLeft: '5px solid transparent', borderRight: '5px solid transparent', borderBottom: '7px solid #1a1a1a' },
  down: { bottom: 1, left: '50%', transform: 'translateX(-50%)', borderLeft: '5px solid transparent', borderRight: '5px solid transparent', borderTop: '7px solid #1a1a1a' },
  left: { left: 1, top: '50%', transform: 'translateY(-50%)', borderTop: '5px solid transparent', borderBottom: '5px solid transparent', borderRight: '7px solid #1a1a1a' },
  right: { right: 1, top: '50%', transform: 'translateY(-50%)', borderTop: '5px solid transparent', borderBottom: '5px solid transparent', borderLeft: '7px solid #1a1a1a' },
}

// Reserves space on the side the arrow sits on, so the triangle never
// overlaps the clue text — the arrow is 7px plus its 1px inset from the edge.
const TEXT_INSET = {
  up: { paddingTop: 10 },
  down: { paddingBottom: 10 },
  left: { paddingLeft: 10 },
  right: { paddingRight: 10 },
}

// Same idea for the 12px bent-arrow SVG (plus its 1px inset).
const BENT_TEXT_INSET = {
  up: { paddingTop: 13 },
  down: { paddingBottom: 13 },
  left: { paddingLeft: 13 },
  right: { paddingRight: 13 },
}

// Unit screen vectors (x right, y down) for mapping the bent-arrow glyph.
const VEC = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }

// Bent arrow for paths that turn after their first cell. The SVG is drawn
// once in canonical form (enter downward, turn left) and mapped onto any
// entry/turn pair with a linear transform: the canonical x axis maps to
// -turn and the y axis to entry. It sits on the entry side, like ARROW_STYLE.
const BENT_POSITION = {
  up: { top: 1, left: '50%', marginLeft: -6 },
  down: { bottom: 1, left: '50%', marginLeft: -6 },
  left: { left: 1, top: '50%', marginTop: -6 },
  right: { right: 1, top: '50%', marginTop: -6 },
}

function BentArrow({ entry, turn }) {
  const [ex, ey] = VEC[entry]
  const [tx, ty] = VEC[turn]
  return (
    <svg
      width={12}
      height={12}
      viewBox="0 0 12 12"
      style={{ position: 'absolute', ...BENT_POSITION[entry], transform: `matrix(${-tx}, ${-ty}, ${ex}, ${ey}, 0, 0)` }}
    >
      <path d="M8 0 V8 H4" fill="none" stroke="#1a1a1a" strokeWidth={1.5} />
      <polygon points="0,8 4.5,5 4.5,11" fill="#1a1a1a" />
    </svg>
  )
}

export default function App() {
  const [board, setBoard] = useState(null)
  const [filled, setFilled] = useState({})

  useEffect(() => {
    supabase.from('boards').select('*').eq('id', BOARD_ID).single()
      .then(({ data }) => setBoard(data))

    supabase.from('solver_sessions')
      .upsert({ id: SESSION_ID, board_id: BOARD_ID, filled_cells: {} }, { onConflict: 'id', ignoreDuplicates: true })
      .then(() => supabase.from('solver_sessions').select('filled_cells').eq('id', SESSION_ID).single())
      .then(({ data }) => data && setFilled(data.filled_cells))

    const channel = supabase
      .channel(`${BOARD_ID}-sync`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'solver_sessions', filter: `id=eq.${SESSION_ID}` },
        (payload) => setFilled(payload.new.filled_cells))
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [])

  // Cell coordinates, not positional index, so a cell shared by two
  // placements (a crossing) resolves to the same filled_cells entry.
  const analysis = useMemo(() => (board ? analyzeBoard(board) : null), [board])

  if (!board) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p>Loading…</p>
      </div>
    )
  }

  const handleChange = async (r, c, value) => {
    const next = { ...filled, [cellKey(r, c)]: value.toUpperCase() }
    setFilled(next)
    await supabase.from('solver_sessions').update({ filled_cells: next }).eq('id', SESSION_ID)
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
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
              return (
                <div
                  key={key}
                  style={{ width: 40, height: 40, background: '#E4EDF2', color: '#1a1a1a', position: 'relative', boxSizing: 'border-box', border: '1px solid #1a1a1a' }}
                >
                  <div
                    style={{
                      width: '100%', height: '100%', boxSizing: 'border-box',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: 9, textAlign: 'center', overflow: 'hidden',
                      padding: 3, ...(info.turnDirection ? BENT_TEXT_INSET : TEXT_INSET)[info.arrowDirection],
                    }}
                  >
                    {info.placement.snapshot.clue}
                  </div>
                  {info.turnDirection
                    ? <BentArrow entry={info.arrowDirection} turn={info.turnDirection} />
                    : <div style={{ width: 0, height: 0, position: 'absolute', ...ARROW_STYLE[info.arrowDirection] }} />}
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
