import { Link } from 'react-router-dom'
import { useListedBoards } from '../useListedBoards'
import LoadFailed from './LoadFailed'

// The listed boards as cards, with the loading, empty and error states. p is the `picker` copy.
// Shared by the landing page picker and the /play page.
export default function BoardList({ p }) {
  const { boards, failed } = useListedBoards()

  if (failed) return <LoadFailed message={p.error} retry={p.retry} />
  if (!boards) return <p role="status">{p.loading}</p>
  if (boards.length === 0) return <p>{p.empty}</p>

  return (
    <ul className="lp-boards">
      {boards.map((b) => (
        <li key={b.id}>
          <Link to={`/b/${b.id}`} className="lp-board">
            <span>{b.title}</span>
            <bdi className="lp-board__size">
              {b.rows}×{b.cols}
            </bdi>
          </Link>
        </li>
      ))}
    </ul>
  )
}
