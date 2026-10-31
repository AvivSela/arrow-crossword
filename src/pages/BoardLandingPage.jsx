import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../supabaseClient'
import { Message, NotFound } from './Message'
import { useStartSession } from '../sessions'

// Keyed on boardId so a different board remounts in the loading state.
export default function BoardLandingPage() {
  const { boardId } = useParams()
  return <Landing key={boardId} boardId={boardId} />
}

function Landing({ boardId }) {
  const [board, setBoard] = useState(null)
  const [status, setStatus] = useState('loading') // 'loading' | 'ready' | 'missing' | 'error'
  const location = useLocation()
  const navigate = useNavigate()
  // Set by the draft editor's Publish; read once, then cleared so a refresh doesn't repeat it.
  const [justPublished] = useState(() => !!location.state?.published)
  const [copied, setCopied] = useState(false)
  const { start, starting, failed: startFailed } = useStartSession(boardId)

  useEffect(() => {
    if (justPublished) navigate(location.pathname, { replace: true, state: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only: clear the router state once
  }, [])

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      window.prompt('Copy this link:', window.location.href)
    }
  }

  useEffect(() => {
    supabase
      .from('boards')
      .select('id, title, rows, cols')
      .eq('id', boardId)
      .eq('status', 'published')
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) return setStatus('error')
        if (!data) return setStatus('missing')
        setBoard(data)
        setStatus('ready')
      })
      .catch(() => setStatus('error'))
  }, [boardId])

  if (status === 'loading') return <Message>Loading…</Message>
  if (status === 'error') return <Message retry>Couldn't load the puzzle.</Message>
  if (status === 'missing') return <NotFound message="This puzzle isn't available right now." />

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 16,
        padding: 16,
        textAlign: 'center',
      }}
      dir="rtl"
    >
      {justPublished && (
        <div
          role="status"
          dir="ltr"
          style={{
            display: 'flex',
            gap: 8,
            alignItems: 'center',
            flexWrap: 'wrap',
            justifyContent: 'center',
            fontSize: 14,
          }}
        >
          <span>Published, unlisted. Share this link.</span>
          <button onClick={copyLink} style={{ fontSize: 14, padding: '4px 10px' }}>
            {copied ? 'Copied ✓' : 'Copy link'}
          </button>
        </div>
      )}
      <h1>{board.title}</h1>
      <p style={{ opacity: 0.6 }}>
        {board.rows}×{board.cols}
      </p>
      <button onClick={start} disabled={starting} style={{ fontSize: 18, padding: '10px 20px' }}>
        {starting ? 'מתחילים…' : 'התחל משחק חדש'}
      </button>
      {startFailed && <p>Couldn't start a session. Try again.</p>}
    </div>
  )
}
