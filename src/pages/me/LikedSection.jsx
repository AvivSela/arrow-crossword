// @ts-check
// The boards this user likes, newest like first. A board no longer readable as published is not listed.

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import BoardCard from '../../landing/BoardCard'
import LoadFailed from '../../landing/LoadFailed'
import { listLikedBoards } from '../../likes'

/** @import { SiteCopy } from '../../types.js' */
/** @import { Likes } from '../../useLikes.js' */
/** @import { ListedBoard } from '../../useListedBoards.js' */

// t is the site copy, likes is what useLikes() returns, and focusSection() gives focus to the section around this. The
// caller keys this on the user, so another user starts from the loading state.
/** @param {{ t: SiteCopy, likes: Likes, focusSection: () => void }} props */
export default function LikedSection({ t, likes, focusSection }) {
  const p = t.me.liked
  const [boards, setBoards] = useState(/** @type {ListedBoard[] | null} */ (null))
  const [failed, setFailed] = useState(false)
  // The one from the first render: the caller keys this on the user, whom it stays good for.
  const [include] = useState(() => likes.include)

  useEffect(() => {
    let active = true
    const fail = (/** @type {unknown} */ error) => {
      console.error('listLikedBoards failed', error)
      if (active) setFailed(true)
    }
    listLikedBoards().then(({ data, error }) => {
      if (error) fail(error)
      else if (active) {
        // No error means the rows are there.
        setBoards(/** @type {ListedBoard[]} */ (data))
        include(/** @type {ListedBoard[]} */ (data).map((b) => b.id))
      }
    }, fail)
    return () => {
      active = false
    }
  }, [include])

  if (failed || likes.loadFailed) return <LoadFailed message={t.likes.loadFailed} retry={t.board.retry} />
  if (!boards || !likes.ready) return <p role="status">{t.me.loading}</p>

  // An unliked card goes at once, and comes back (with its message) if the write fails.
  const shown = boards.filter((b) => likes.isLiked(b.id))
  if (shown.length === 0) {
    return (
      <div className="me-stack">
        <p>{p.empty}</p>
        <div className="lp-actions">
          <Link to="/play" className="lp-cta">
            {p.browse}
          </Link>
        </div>
      </div>
    )
  }

  /** @param {string} boardId */
  function toggle(boardId) {
    // The heart is about to take its card away; focus must not go with it.
    const focused = document.activeElement
    if (focused?.closest('li')?.dataset.board === boardId) focusSection()
    likes.toggle(boardId)
  }

  return (
    <ul className="lp-boards">
      {shown.map((b) => (
        <BoardCard key={b.id} t={t} likes={{ ...likes, toggle }} board={b} />
      ))}
    </ul>
  )
}
