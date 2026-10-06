import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../supabaseClient'
import { Message, NotFound } from './Message'

export default function BoardLandingPage() {
  const { boardId } = useParams()
  const navigate = useNavigate()
  const [board, setBoard] = useState(null)
  const [status, setStatus] = useState('loading') // 'loading' | 'ready' | 'missing' | 'error'
  const [starting, setStarting] = useState(false)
  const [startFailed, setStartFailed] = useState(false)

  useEffect(() => {
    setStatus('loading')
    supabase.from('boards').select('id, title, rows, cols').eq('id', boardId).maybeSingle()
      .then(({ data, error }) => {
        if (error) return setStatus('error')
        if (!data) return setStatus('missing')
        setBoard(data)
        setStatus('ready')
      })
  }, [boardId])

  // The only place a session row is created (the solver page never upserts).
  const startSession = async () => {
    setStarting(true)
    setStartFailed(false)
    const id = crypto.randomUUID()
    const { error } = await supabase.from('solver_sessions').insert({ id, board_id: boardId, filled_cells: {} })
    if (error) {
      setStarting(false)
      setStartFailed(true)
      return
    }
    navigate(`/b/${boardId}/s/${id}`)
  }

  if (status === 'loading') return <Message>Loading…</Message>
  if (status === 'error') return <Message retry>Couldn't load the puzzle.</Message>
  if (status === 'missing') return <NotFound message="This puzzle isn't available right now." />

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 16, textAlign: 'center' }} dir="rtl">
      <h1>{board.title}</h1>
      <p style={{ opacity: 0.6 }}>{board.rows}×{board.cols}</p>
      <button onClick={startSession} disabled={starting} style={{ fontSize: 18, padding: '10px 20px' }}>
        {starting ? 'מתחילים…' : 'התחל משחק חדש'}
      </button>
      {startFailed && <p>Couldn't start a session. Try again.</p>}
    </div>
  )
}
