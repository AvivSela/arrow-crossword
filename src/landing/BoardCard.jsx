// A board as a card: the link to its page and, beside it (not inside), the heart.

import { Link } from 'react-router-dom'
import LikeButton from '../components/LikeButton'

export default function BoardCard({ t, likes, board }) {
  return (
    <li className="lp-boardcard" data-board={board.id}>
      <Link to={`/b/${board.id}`} className="lp-board">
        <span>{board.title}</span>
        <bdi className="lp-board__size">
          {board.rows}×{board.cols}
        </bdi>
      </Link>
      <LikeButton t={t} likes={likes} boardId={board.id} title={board.title} />
    </li>
  )
}
