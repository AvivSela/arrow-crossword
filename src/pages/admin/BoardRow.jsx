// One board in a moderation list: a summary line that expands to the clues, the link and the actions. No grid is
// drawn: nothing checks geometry on the server, and a broken board must not block its own take-down.

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { isStale, isWaiting, moderateBoard } from '../../admin'
import { cx } from '../../cx'
import { useReturnFocus } from '../author/useReturnFocus'
import { BTN, BTN_GHOST } from '../author/ui'

// Placements are whatever the row holds, so anything that is not a string is shown as missing.
const text = (value) => (typeof value === 'string' && value ? value : '—')

function Clues({ a, placements }) {
  if (!Array.isArray(placements) || placements.length === 0) return <p>{a.noClues}</p>
  return (
    <ol className="ad-clues">
      {placements.map((p, i) => (
        <li key={i}>
          <bdi>{text(p?.snapshot?.clue)}</bdi>
          <strong>
            <bdi>{text(p?.snapshot?.answer)}</bdi>
          </strong>
        </li>
      ))}
    </ol>
  )
}

function Actions({ a, board, onChanged }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const removeButton = useReturnFocus(confirming)
  const waiting = isWaiting(board)

  async function decide(action, element) {
    setBusy(true)
    setError(null)
    // Taken now: the row may be gone from this list once it is fetched again.
    const panel = element.closest('[role="tabpanel"]')
    const { error: e } = await moderateBoard(board, action)
    if (e) {
      console.error('admin_moderate failed', e)
      setError(e)
    } else {
      panel?.focus()
      await onChanged()
    }
    setConfirming(false)
    setBusy(false)
  }

  async function reload() {
    setBusy(true)
    await onChanged()
    setError(null)
    setBusy(false)
  }

  const button = (action, label) => (
    <button type="button" onClick={(e) => decide(action, e.currentTarget)} disabled={busy} className={BTN}>
      {label}
    </button>
  )

  return (
    <div className="au-bar">
      <Link to={`/b/${board.id}`}>{a.open}</Link>
      {confirming ? (
        <span className="au-confirm">
          <span>{a.confirmRemove}</span>
          {button('remove', a.remove)}
          <button
            type="button"
            // eslint-disable-next-line jsx-a11y/no-autofocus -- the confirmation opens on a user click; focus the safe choice
            autoFocus
            onClick={() => setConfirming(false)}
            disabled={busy}
            className={BTN_GHOST}
          >
            {a.cancel}
          </button>
        </span>
      ) : (
        <>
          {(waiting || !board.listed) && button('list', board.listed ? a.keepListed : a.list)}
          {(waiting || board.listed) && button('unlist', board.listed ? a.unlist : a.keepUnlisted)}
          <button
            type="button"
            ref={removeButton}
            onClick={() => setConfirming(true)}
            disabled={busy}
            className={BTN_GHOST}
          >
            {a.remove}
          </button>
        </>
      )}
      {error &&
        (isStale(error) ? (
          <p role="alert" className="au-error">
            {a.stale}{' '}
            <button type="button" onClick={reload} disabled={busy} className="lp-link-btn">
              {a.reload}
            </button>
          </p>
        ) : (
          <p role="alert" className="au-error">
            {a.actionFailed}{' '}
            <bdi dir="ltr" lang="en">
              {error.message}
            </bdi>
          </p>
        ))}
    </div>
  )
}

export default function BoardRow({ a, board, onChanged }) {
  const removed = board.status === 'removed'
  const state = removed ? 'removed' : board.listed ? 'listed' : 'unlisted'
  return (
    <li className="lp-card ad-row">
      <details>
        <summary className="ad-summary">
          <span className="ad-title">
            <bdi>{board.title || a.untitled}</bdi>
          </span>{' '}
          <bdi className="au-meta">
            {board.rows}×{board.cols}
          </bdi>{' '}
          <span className="au-meta">
            {a.owner} <bdi>{board.owner_short ?? a.noOwner}</bdi>
          </span>{' '}
          <span className={cx('lp-badge', state === 'listed' && 'lp-badge--on')}>{a.state[state]}</span>{' '}
          {isWaiting(board) && <span className="lp-badge">{a.state.waiting}</span>}
        </summary>
        <div className="au-stack ad-body">
          <Clues a={a} placements={board.placements} />
          {!removed && <Actions a={a} board={board} onChanged={onChanged} />}
        </div>
      </details>
    </li>
  )
}
