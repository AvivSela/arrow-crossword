import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { supabase } from '../supabaseClient'
import { Message, NotFound } from './Message'
import { useStartSession } from '../sessions'

export default function BoardLandingPage() {
  const { boardId } = useParams()
  const [board, setBoard] = useState(null)
  const [status, setStatus] = useState('loading') // 'loading' | 'ready' | 'missing' | 'error'
  const { start, starting, failed: startFailed } = useStartSession(boardId)

  useEffect(() => {
    setStatus('loading')
    supabase.from('boards').select('id, title, rows, cols').eq('id', boardId).eq('status', 'published').maybeSingle()
      .then(({ data, error }) => {
        if (error) return setStatus('error')
        if (!data) return setStatus('missing')
        setBoard(data)
        setStatus('ready')
      })
  }, [boardId])

  if (status === 'loading') return <Message>Loading…</Message>
  if (status === 'error') return <Message retry>Couldn't load the puzzle.</Message>
  if (status === 'missing') return <NotFound message="This puzzle isn't available right now." />

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 16, textAlign: 'center' }} dir="rtl">
      <h1>{board.title}</h1>
      <p style={{ opacity: 0.6 }}>{board.rows}×{board.cols}</p>
      <button onClick={start} disabled={starting} style={{ fontSize: 18, padding: '10px 20px' }}>
        {starting ? 'מתחילים…' : 'התחל משחק חדש'}
      </button>
      {startFailed && <p>Couldn't start a session. Try again.</p>}
    </div>
  )
}
