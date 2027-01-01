// @ts-check
import { Link } from 'react-router-dom'
import PageMessage from './landing/PageMessage'
import { useStartSession } from './sessions'
import { DocumentTitle } from './useDocumentTitle'

/** @import { SiteCopy } from './types.js' */
/** @import { SessionLoadStatus } from './useSessionState.js' */

// Starts a game on the board and opens it, as the board page's button does.
/** @param {{ t: SiteCopy, boardId: string, title: string | undefined }} props */
function NewGame({ t, boardId, title }) {
  const { start, starting, failed } = useStartSession(boardId, title)
  return (
    <>
      <button type="button" className="lp-cta" onClick={start} disabled={starting}>
        {starting ? t.board.starting : t.solver.newSession}
      </button>
      {failed && (
        <p role="alert" className="lp-note">
          {t.board[failed]}
        </p>
      )}
    </>
  )
}

// The page while there is no board to solve: loading, no such game, a failed load or a missing board.
/**
 * @param {{ t: SiteCopy, status: SessionLoadStatus, boardId: string, title: string | undefined,
 *   onRetry: () => void }} props
 */
export default function SessionStatus({ t, status, boardId, title, onRetry }) {
  if (status === 'loading') {
    return (
      <section className="sv-page">
        <DocumentTitle />
        <p role="status">{t.board.loading}</p>
      </section>
    )
  }
  const back = (
    <Link to="/play" className="lp-cta lp-cta--ghost">
      {t.board.back}
    </Link>
  )
  if (status === 'no-session') {
    return (
      <PageMessage title={t.solver.noSession}>
        <NewGame t={t} boardId={boardId} title={title} />
        {back}
      </PageMessage>
    )
  }
  return (
    <PageMessage title={status === 'error' ? t.board.error : t.board.missing}>
      {status === 'error' && (
        <button type="button" className="lp-cta" onClick={onRetry}>
          {t.board.retry}
        </button>
      )}
      {back}
    </PageMessage>
  )
}
