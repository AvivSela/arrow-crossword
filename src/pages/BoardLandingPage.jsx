// @ts-check
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../supabaseClient'
import SiteShell from '../landing/SiteShell'
import PageMessage from '../landing/PageMessage'
import LikeButton from '../components/LikeButton'
import { useStartSession } from '../sessions'
import { gamePath, getLastGame } from '../lastGame'
import { useLikes } from '../useLikes'
import { DocumentTitle } from '../useDocumentTitle'

/** @import { BoardsRow } from '../dbTypes.js' */
/** @import { SiteCopy } from '../types.js' */
/** @import { Likes } from '../useLikes.js' */

/** @typedef {Pick<BoardsRow, 'id' | 'title' | 'description' | 'rows' | 'cols'>} LandingBoard */

// The heart among the board's actions. Rendered only once the board is shown.
/** @param {{ t: SiteCopy, likes: Likes, board: Pick<BoardsRow, 'id' | 'title'> }} props */
function BoardHeart({ t, likes, board }) {
  return (
    <>
      <LikeButton t={t} likes={likes} boardId={board.id} title={board.title} />
      {likes.loadFailed && (
        <p role="alert" className="lp-like__note">
          {t.likes.loadFailed}
        </p>
      )}
    </>
  )
}

// Keyed on boardId so a different board remounts in the loading state.
export default function BoardLandingPage() {
  // The route always has :boardId.
  const boardId = /** @type {string} */ (useParams().boardId)
  return <Landing key={boardId} boardId={boardId} />
}

/** @param {{ boardId: string }} props */
function Landing({ boardId }) {
  const [board, setBoard] = useState(/** @type {LandingBoard | null} */ (null))
  const [status, setStatus] = useState('loading') // 'loading' | 'ready' | 'missing' | 'error'
  const location = useLocation()
  const navigate = useNavigate()
  // Set by the draft editor's Publish; read once, then cleared so a refresh doesn't repeat it.
  const [justPublished] = useState(() => !!location.state?.published)
  const [copied, setCopied] = useState(false)
  const { start, starting, failed: startFailed } = useStartSession(boardId, board?.title)
  const [lastGame] = useState(getLastGame)
  // Here rather than in the heart, so the likes load alongside the board.
  const likes = useLikes()

  useEffect(() => {
    if (justPublished) navigate(location.pathname, { replace: true, state: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only: clear the router state once
  }, [])

  const copyLink = async (/** @type {string} */ promptText) => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      window.prompt(promptText, window.location.href)
    }
  }

  useEffect(() => {
    // The query builder's then() returns a real Promise, though it is typed PromiseLike.
    ;/** @type {Promise<void>} */ (
      supabase
        .from('boards')
        .select('id, title, description, rows, cols')
        .eq('id', boardId)
        .eq('status', 'published')
        .maybeSingle()
        .then(({ data, error }) => {
          if (error) return setStatus('error')
          if (!data) return setStatus('missing')
          setBoard(data)
          setStatus('ready')
        })
    ).catch(() => setStatus('error'))
  }, [boardId])

  return (
    <SiteShell account>
      {({ t }) => {
        const p = t.board
        const back = (
          <Link to="/play" className="lp-cta lp-cta--ghost">
            {p.back}
          </Link>
        )

        if (status === 'error' || status === 'missing') {
          return (
            <PageMessage title={status === 'error' ? p.error : p.missing}>
              {status === 'error' && (
                <button type="button" className="lp-cta" onClick={() => window.location.reload()}>
                  {p.retry}
                </button>
              )}
              {back}
            </PageMessage>
          )
        }

        let body
        if (status === 'loading') body = <p role="status">{p.loading}</p>
        else {
          // 'ready' is only set together with the board, hence the casts below.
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
              <h1 className="lp-title lp-title--block">{/** @type {LandingBoard} */ (board).title}</h1>
              {
                /** @type {LandingBoard} */ (board).description?.trim() && (
                  <p className="lp-desc" dir="auto">
                    {/** @type {LandingBoard} */ (board).description}
                  </p>
                )
              }
              <p className="lp-size">
                {p.size}{' '}
                <bdi>
                  {/** @type {LandingBoard} */ (board).rows}×{/** @type {LandingBoard} */ (board).cols}
                </bdi>
              </p>
              <div className="lp-actions">
                <button type="button" className="lp-cta" onClick={start} disabled={starting}>
                  {starting ? p.starting : p.start}
                </button>
                {lastGame?.boardId === boardId && (
                  <Link to={gamePath(lastGame)} className="lp-cta lp-cta--ghost">
                    {p.resume}
                  </Link>
                )}
                {back}
                <BoardHeart t={t} likes={likes} board={/** @type {LandingBoard} */ (board)} />
              </div>
              {startFailed && (
                <p role="alert" className="lp-note">
                  {p[startFailed]}
                </p>
              )}
            </>
          )
        }

        return (
          <section className="lp-intro lp-section">
            {/* The site name alone while loading. */}
            <DocumentTitle name={board?.title} />
            {body}
          </section>
        )
      }}
    </SiteShell>
  )
}
