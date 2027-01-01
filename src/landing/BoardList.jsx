// @ts-check
import { Link } from 'react-router-dom'
import { useListedBoards } from '../useListedBoards'
import { useLikes } from '../useLikes'
import BoardCard from './BoardCard'
import LoadFailed from './LoadFailed'

/** @import { SiteCopy } from '../types.js' */

// The listed boards as cards, with the loading, empty and error states. t is the site copy.
// The /play page's list.
/** @param {{ t: SiteCopy }} props */
export default function BoardList({ t }) {
  const p = t.picker
  const { boards, failed } = useListedBoards()
  const likes = useLikes()

  if (failed) return <LoadFailed message={p.error} retry={p.retry} />
  if (!boards) return <p role="status">{p.loading}</p>
  if (boards.length === 0)
    return (
      <>
        <p>{p.empty}</p>
        <p>
          <Link to="/me/boards" className="lp-cta lp-cta--sm">
            {p.emptyAction}
          </Link>
        </p>
      </>
    )

  return (
    <>
      {likes.loadFailed && (
        <p role="alert" className="lp-like__failed">
          {t.likes.loadFailed}
        </p>
      )}
      <ul className="lp-boards">
        {boards.map((b) => (
          <BoardCard key={b.id} t={t} likes={likes} board={b} />
        ))}
      </ul>
    </>
  )
}
