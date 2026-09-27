import { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabaseClient'
import { analyzeBoard, cellKey, getCellInfo } from './boardRender'

const SESSION_ID = 'b8982108-4d07-4b05-9f2a-77ec7219649f' // one fixed row for the MVP; solver_sessions.id is uuid
const BOARD_ID = 'board-1'

const ARROW_STYLE = {
  up: { top: 2, left: '50%', transform: 'translateX(-50%)', borderLeft: '5px solid transparent', borderRight: '5px solid transparent', borderBottom: '7px solid #1a1a1a' },
  down: { bottom: 2, left: '50%', transform: 'translateX(-50%)', borderLeft: '5px solid transparent', borderRight: '5px solid transparent', borderTop: '7px solid #1a1a1a' },
  left: { left: 2, top: '50%', transform: 'translateY(-50%)', borderTop: '5px solid transparent', borderBottom: '5px solid transparent', borderRight: '7px solid #1a1a1a' },
  right: { right: 2, top: '50%', transform: 'translateY(-50%)', borderTop: '5px solid transparent', borderBottom: '5px solid transparent', borderLeft: '7px solid #1a1a1a' },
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
          gap: 4,
          direction: 'rtl',
        }}
      >
        {Array.from({ length: board.rows }).map((_, r) =>
          Array.from({ length: board.cols }).map((_, c) => {
            const info = getCellInfo(board, analysis, r, c, { rtl: true })
            const key = `${r}-${c}`

            if (info.type === 'block') {
              return <div key={key} style={{ width: 40, height: 40, background: '#111' }} />
            }

            if (info.type === 'clue') {
              return (
                <div
                  key={key}
                  style={{ width: 40, height: 40, background: '#E4EDF2', color: '#1a1a1a', position: 'relative' }}
                >
                  <div
                    style={{
                      width: '100%', height: '100%',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: 9, textAlign: 'center', overflow: 'hidden', padding: 2,
                    }}
                  >
                    {info.placement.snapshot.clue}
                  </div>
                  <div style={{ width: 0, height: 0, position: 'absolute', ...ARROW_STYLE[info.arrowDirection] }} />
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
                  style={{ width: 40, height: 40, textAlign: 'center', fontSize: 20, fontFamily: 'inherit' }}
                  onChange={(e) => handleChange(r, c, e.target.value)}
                />
              )
            }

            return <div key={key} style={{ width: 40, height: 40 }} />
          })
        )}
      </div>
    </div>
  )
}
