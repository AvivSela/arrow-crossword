// @ts-check
// The author area's whole-page states, inside the site frame: loading, a failed load and not-found.

import { Link } from 'react-router-dom'
import PageLoading from '../landing/PageLoading'
import PageMessage from '../landing/PageMessage'
import { cx } from '../cx'
import { useAuthorCopy } from './author/authorCopy'

export function Loading() {
  const a = useAuthorCopy()
  return <PageLoading text={a.loading} />
}

// A board that failed to load: what failed, retry and the way back to the board list.
/** @param {{ title: string }} props */
export function LoadError({ title }) {
  const a = useAuthorCopy()
  return (
    <PageMessage title={title}>
      <button type="button" className="lp-cta" onClick={() => window.location.reload()}>
        {a.retry}
      </button>
      <Link to="/me/boards" className="lp-cta lp-cta--ghost">
        {a.myBoards}
      </Link>
    </PageMessage>
  )
}

export function NotFound({ board = false }) {
  const a = useAuthorCopy()
  return (
    <PageMessage title={board ? a.boardMissing : a.pageMissing}>
      {board && (
        <Link to="/me/boards" className="lp-cta">
          {a.myBoards}
        </Link>
      )}
      <Link to="/play" className={cx('lp-cta', board && 'lp-cta--ghost')}>
        {a.backToPuzzles}
      </Link>
    </PageMessage>
  )
}
