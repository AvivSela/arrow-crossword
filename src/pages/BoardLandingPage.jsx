import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../supabaseClient'
import SiteShell from '../landing/SiteShell'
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

  const copyLink = async (promptText) => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      window.prompt(promptText, window.location.href)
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

  return (
    <SiteShell>
      {({ t }) => {
        const p = t.board
        const back = (
          <Link to="/play" className="lp-cta lp-cta--ghost">
            {p.back}
          </Link>
        )

        let body
        if (status === 'loading') body = <p role="status">{p.loading}</p>
        else if (status !== 'ready') {
          body = (
            <>
              <h1 className="lp-h2">{status === 'error' ? p.error : p.missing}</h1>
              <div className="lp-actions">
                {status === 'error' && (
                  <button type="button" className="lp-cta" onClick={() => window.location.reload()}>
                    {p.retry}
                  </button>
                )}
                {back}
              </div>
            </>
          )
        } else {
          body = (
            <>
              {justPublished && (
                <div role="status" className="lp-published">
                  <span>{p.published}</span>
                  <button
                    type="button"
                    className="lp-cta lp-cta--ghost lp-cta--sm"
                    onClick={() => copyLink(p.copyPrompt)}
                  >
                    {copied ? p.copied : p.copy}
                  </button>
                </div>
              )}
              <p className="lp-eyebrow">{t.hero.eyebrow}</p>
              <h1 className="lp-title lp-title--block">{board.title}</h1>
              <p className="lp-size">
                {p.size}{' '}
                <bdi>
                  {board.rows}×{board.cols}
                </bdi>
              </p>
              <div className="lp-actions">
                <button type="button" className="lp-cta" onClick={start} disabled={starting}>
                  {starting ? p.starting : p.start}
                </button>
                {back}
              </div>
              {startFailed && (
                <p role="alert" className="lp-note">
                  {p.startFailed}
                </p>
              )}
            </>
          )
        }

        return <section className="lp-intro lp-section">{body}</section>
      }}
    </SiteShell>
  )
}
