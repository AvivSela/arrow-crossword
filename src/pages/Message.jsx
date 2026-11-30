// The author area's whole-page states, inside the site frame: loading, a failed load and not-found.

import { Link } from 'react-router-dom'
import PageMessage from '../landing/PageMessage'
import { cx } from '../cx'
import { useAuthorCopy } from './author/authorCopy'

export function Loading() {
  const a = useAuthorCopy()
  return (
    <section className="lp-intro lp-section">
      <p role="status">{a.loading}</p>
    </section>
  )
}

// What failed, the server's own words when there are any, retry and a way out (the board list, or the puzzles).
export function LoadError({ title, detail, toBoards = false }) {
  const a = useAuthorCopy()
  return (
    <PageMessage title={title}>
      {detail && (
        <p className="au-detail" dir="ltr" lang="en">
          {detail}
        </p>
      )}
      <button type="button" className="lp-cta" onClick={() => window.location.reload()}>
        {a.retry}
      </button>
      <Link to={toBoards ? '/author' : '/play'} className="lp-cta lp-cta--ghost">
        {toBoards ? a.myBoards : a.backToPuzzles}
      </Link>
    </PageMessage>
  )
}

export function NotFound({ board = false }) {
  const a = useAuthorCopy()
  return (
    <PageMessage title={board ? a.boardMissing : a.pageMissing}>
      {board && (
        <Link to="/author" className="lp-cta">
          {a.myBoards}
        </Link>
      )}
      <Link to="/play" className={cx('lp-cta', board && 'lp-cta--ghost')}>
        {a.backToPuzzles}
      </Link>
    </PageMessage>
  )
}
