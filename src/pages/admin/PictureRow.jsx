// @ts-check
// Taking down a used picture removes the boards and clues that use it first, then the file; an unused one only
// has its file deleted. Both steps can be repeated if the second fails.

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { authorOf, deletePictures, kilobytes, takeDownPicture } from '../../admin'
import { BTN, BTN_GHOST } from '../author/ui'
import { useReturnFocus } from '../author/useReturnFocus'
import Author from './Author'
import Picture from './Picture'

/** @import { AdminPictureRow } from '../../dbTypes.js' */
/** @import { AdminCopy } from '../../types.js' */

/** @param {{ a: AdminCopy, row: AdminPictureRow, onChanged: (name: string) => void }} props */
export default function PictureRow({ a, row, onChanged }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(/** @type {Error | null} */ (null))
  const [tookDown, setTookDown] = useState(false) // the boards and clues are gone; only the file is left
  const openButton = useReturnFocus(confirming)
  const live = row.boards.filter((b) => b.status !== 'removed')
  const used = !tookDown && (live.length > 0 || row.clues > 0)
  const drafts = row.drafts ?? 0 // draft boards that hold the file; a count only, drafts are private

  async function remove() {
    setBusy(true)
    setFailed(null)
    if (used) {
      const { error } = await takeDownPicture(row.name)
      if (error) {
        console.error('admin_take_down_picture failed', error)
        setFailed(error)
        setBusy(false)
        return
      }
      setTookDown(true)
    }
    const { error } = await deletePictures([row.name])
    if (error) {
      console.error('picture delete failed', error)
      setFailed(error)
      setBusy(false)
      return
    }
    setBusy(false)
    onChanged(row.name)
  }

  return (
    <li className="lp-card ad-row">
      <Picture a={a} src={row.name} alt={a.pictureOf(/** @type {string} */ (authorOf(row).label))} />
      <p className="au-meta">
        <bdi>{kilobytes(row.size)}</bdi> · <bdi>{new Date(row.created_at).toLocaleDateString()}</bdi> · {a.owner}{' '}
        <Author row={row} />
      </p>
      {drafts > 0 && (
        <p className="au-meta" role="note">
          {a.heldByDrafts(drafts)}
        </p>
      )}
      {row.boards.length > 0 || used ? (
        <ul>
          {row.boards.map((b) => (
            <li key={b.id}>
              <Link to={`/b/${b.id}`}>
                <bdi>{b.title || a.untitled}</bdi>
              </Link>{' '}
              <span className="au-meta">{a.boardStatus[b.status]}</span>
            </li>
          ))}
          {row.clues > 0 && <li>{a.usedByClues(row.clues)}</li>}
        </ul>
      ) : (
        drafts === 0 && <p className="au-meta">{a.unusedPicture}</p>
      )}
      <div className="au-bar">
        {confirming ? (
          <span className="au-confirm">
            <span>
              {used ? a.confirmTakeDown(live.length, row.clues) : a.confirmDelete}
              {drafts > 0 && ` ${a.confirmDrafts(drafts)}`}
            </span>
            <button type="button" onClick={remove} disabled={busy} className={BTN}>
              {used ? a.remove : a.deletePicture}
            </button>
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
          <button type="button" ref={openButton} onClick={() => setConfirming(true)} className={BTN_GHOST}>
            {used ? a.remove : a.deletePicture}
          </button>
        )}
      </div>
      {failed && (
        <p role="alert" className="au-error">
          {a.pictureActionFailed}{' '}
          <bdi dir="ltr" lang="en">
            {failed.message}
          </bdi>
        </p>
      )}
    </li>
  )
}
