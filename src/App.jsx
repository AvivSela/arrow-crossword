import { useEffect, useState } from 'react'
import { supabase } from './supabaseClient'

const SESSION_ID = 'b8982108-4d07-4b05-9f2a-77ec7219649f' // one fixed row for the MVP; solver_sessions.id is uuid

export default function App() {
  const [board, setBoard] = useState(null)
  const [filled, setFilled] = useState({})

  useEffect(() => {
    supabase.from('boards').select('*').eq('id', 'board-1').single()
      .then(({ data }) => setBoard(data))

    supabase.from('solver_sessions')
      .upsert({ id: SESSION_ID, board_id: 'board-1', filled_cells: {} }, { onConflict: 'id', ignoreDuplicates: true })
      .then(() => supabase.from('solver_sessions').select('filled_cells').eq('id', SESSION_ID).single())
      .then(({ data }) => data && setFilled(data.filled_cells))

    const channel = supabase
      .channel('board-1-sync')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'solver_sessions', filter: `id=eq.${SESSION_ID}` },
        (payload) => setFilled(payload.new.filled_cells))
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [])

  if (!board) return <p>Loading…</p>

  const placement = board.placements[0]

  const handleChange = async (i, value) => {
    const next = { ...filled, [i]: value.toUpperCase() }
    setFilled(next)
    await supabase.from('solver_sessions').update({ filled_cells: next }).eq('id', SESSION_ID)
  }

  return (
    <div style={{ display: 'flex', gap: 8 }}>
      <div style={{ width: 40, height: 40, background: '#333', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {placement.snapshot.clue} →
      </div>
      {[0, 1, 2, 3, 4].map((i) => (
        <input
          key={i}
          value={filled[i] || ''}
          maxLength={1}
          style={{ width: 40, height: 40, textAlign: 'center', fontSize: 20 }}
          onChange={(e) => handleChange(i, e.target.value)}
        />
      ))}
    </div>
  )
}
