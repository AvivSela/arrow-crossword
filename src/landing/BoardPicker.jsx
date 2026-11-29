import { Link } from 'react-router-dom'
import { useListedBoards } from '../useListedBoards'

export default function BoardPicker({ t }) {
  const p = t.picker
  const { boards, failed } = useListedBoards()

  let body
  if (failed) {
    body = (
      <p role="alert">
        {p.error}{' '}
        <button type="button" className="lp-link-btn" onClick={() => window.location.reload()}>
          {p.retry}
        </button>
      </p>
    )
  } else if (!boards) body = <p role="status">{p.loading}</p>
  else if (boards.length === 0) body = <p>{p.empty}</p>
  else {
    body = (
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

  return (
    <section id="boards" className="lp-section" aria-labelledby="picker-title">
      <h2 id="picker-title" className="lp-h2">
        {p.title}
      </h2>
      {body}
    </section>
  )
}
