// The boards this user has published, including those since taken down, newest first. Drafts stay in /author.

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../supabaseClient'
import { cx } from '../../cx'
import LoadFailed from '../../landing/LoadFailed'

function BoardRow({ p, board }) {
  // A taken-down board has no public page to link to.
  const removed = board.status === 'removed'
  const title = board.title || p.untitled
  const mark = removed ? 'removed' : board.listed ? 'listed' : 'unlisted'
  return (
    <li className="lp-card lp-row">
      {removed ? (
        <span className="lp-row__title">
          <bdi>{title}</bdi>
        </span>
      ) : (
        <Link to={`/b/${board.id}`} className="lp-row__title">
          <bdi>{title}</bdi>
        </Link>
      )}
      <bdi className="lp-board__size">
        {board.rows}×{board.cols}
      </bdi>
      <span className={cx('lp-badge', mark === 'listed' && 'lp-badge--on')}>{p[mark]}</span>
      {!removed && (
        <Link to={`/author/${board.id}`} className="me-row__edit" aria-label={p.editLabel(title)}>
          {p.edit}
        </Link>
      )}
    </li>
  )
}

// t is the site copy. The caller keys this on userId, so another user starts from the loading state.
export default function PublishedTab({ t, userId }) {
  const p = t.me.published
  const [boards, setBoards] = useState(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let active = true
    const fail = (error) => {
      console.error('Loading published boards failed', error)
      if (active) setFailed(true)
    }
    // RLS also returns other authors' public rows, so the query filters by owner.
    supabase
      .from('boards')
      .select('id, title, status, listed, rows, cols')
      .eq('owner_id', userId)
      .in('status', ['published', 'removed'])
      .order('published_at', { ascending: false })
      .then(({ data, error }) => {
        if (error) fail(error)
        else if (active) setBoards(data)
      }, fail)
    return () => {
      active = false
    }
  }, [userId])

  let body
  if (failed) body = <LoadFailed message={p.loadError} retry={t.board.retry} />
  else if (!boards) body = <p role="status">{t.me.loading}</p>
  else if (boards.length === 0) {
    body = (
      <>
        <p>{p.empty}</p>
        <div className="lp-actions">
          <Link to="/author" className="lp-cta">
            {p.create}
          </Link>
        </div>
      </>
    )
  } else {
    body = (
      <ul className="lp-list">
        {boards.map((b) => (
          <BoardRow key={b.id} p={p} board={b} />
        ))}
      </ul>
    )
  }

  return <div className="me-stack">{body}</div>
}
