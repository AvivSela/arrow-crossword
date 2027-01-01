// @ts-check
// One board in a moderation list: a summary line that expands to the clues, the link and the actions. No grid is
// drawn: nothing checks geometry on the server, and a broken board must not block its own take-down.

import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { isStale, isWaiting, moderateBoard } from '../../admin'
import Author from './Author'
import Picture from './Picture'
import { cx } from '../../cx'
import { useReturnFocus } from '../author/useReturnFocus'
import { BTN, BTN_GHOST } from '../author/ui'

/** @import { AdminBoardRow } from '../../dbTypes.js' */
/** @import { AdminCopy } from '../../types.js' */
/** @typedef {{ a: AdminCopy, board: AdminBoardRow, onChanged: () => PromiseLike<boolean> }} RowProps */

// Placements are whatever the row holds, so anything that is not a string is shown as missing.
const text = (/** @type {unknown} */ value) => (typeof value === 'string' && value ? value : '—')

/** @param {{ a: AdminCopy, placements: AdminBoardRow['placements'] }} props */
function Clues({ a, placements }) {
  if (!Array.isArray(placements) || placements.length === 0) return <p>{a.noClues}</p>
  return (
    <ol className="ad-clues">
      {placements.map((p, i) => (
        <li key={i}>
          {typeof p?.snapshot?.image === 'string' ? (
            <span>
              <Picture a={a} alt={a.picture(i + 1)} src={p.snapshot.image} />
              {/* Screen reader users hear the description, so it is reviewed too. */}
              {typeof p.snapshot.clue === 'string' && <bdi> {p.snapshot.clue}</bdi>}
            </span>
          ) : (
            <bdi>{text(p?.snapshot?.clue)}</bdi>
          )}
          <strong>
            <bdi>{text(p?.snapshot?.answer)}</bdi>
          </strong>
        </li>
      ))}
    </ol>
  )
}

/** @param {RowProps} props */
function Actions({ a, board, onChanged }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(/** @type {{ seen: string, error: Error } | null} */ (null))
  // An error belongs to the version of the board it was about: once the list brings another, it is gone.
  const error = failed?.seen === board.updated_at ? failed.error : null
  // The button to give focus back to once it is enabled again.
  const refocus = useRef(/** @type {HTMLElement | null} */ (null))
  const removeButton = useReturnFocus(confirming)
  const waiting = isWaiting(board)

  useEffect(() => {
    if (busy) return
    if (document.activeElement === document.body) refocus.current?.focus()
    refocus.current = null
  }, [busy])

  /**
   * @param {Parameters<typeof moderateBoard>[1]} action
   * @param {HTMLElement} element
   */
  async function decide(action, element) {
    setBusy(true)
    setFailed(null)
    // Taken now: the row may be gone from this list once it is fetched again.
    const panel = /** @type {HTMLElement | null} */ (element.closest('[role="tabpanel"]'))
    const { error: e } = await moderateBoard(board, action)
    if (e) {
      console.error('admin_moderate failed', e)
      setFailed({ error: e, seen: board.updated_at })
      refocus.current = element
    } else {
      panel?.focus()
      await onChanged()
    }
    setConfirming(false)
    setBusy(false)
  }

  /** @param {HTMLElement} element */
  async function reload(element) {
    const panel = /** @type {HTMLElement | null} */ (element.closest('[role="tabpanel"]'))
    setBusy(true)
    if (await onChanged()) {
      panel?.focus()
      setFailed(null)
    } else {
      refocus.current = element
    }
    setBusy(false)
  }

  const button = (/** @type {Parameters<typeof moderateBoard>[1]} */ action, /** @type {string} */ label) => (
    <button type="button" onClick={(e) => decide(action, e.currentTarget)} disabled={busy} className={BTN}>
      {label}
    </button>
  )

  return (
    <div className="au-bar">
      <Link to={`/b/${board.id}`} className={BTN_GHOST}>
        {a.open}
      </Link>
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
            <button type="button" onClick={(e) => reload(e.currentTarget)} disabled={busy} className="lp-link-btn">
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

/** @param {RowProps} props */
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
            {a.owner} <Author row={board} fallback={a.noOwner} />
          </span>{' '}
          <span className={cx('lp-badge', state === 'listed' && 'lp-badge--on')}>{a.state[state]}</span>{' '}
          {isWaiting(board) && <span className="lp-badge">{a.state.waiting}</span>}
        </summary>
        <div className="au-stack ad-body">
          {board.description && (
            <p className="ad-desc">
              {a.description} <bdi>{board.description}</bdi>
            </p>
          )}
          <Clues a={a} placements={board.placements} />
          {!removed && <Actions a={a} board={board} onChanged={onChanged} />}
        </div>
      </details>
    </li>
  )
}
