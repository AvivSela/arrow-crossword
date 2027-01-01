// @ts-check
// A picture definition in the clue form: the picture, its place on the board and its description.

import { imageUrl } from '../../boardImages'
import { cx } from '../../cx'
import { hasVisibleText, MAX_ALT_LENGTH } from '../../clueBankRules'
import { useAuthorCopy } from './authorCopy'
import { BTN_GHOST } from './ui'

/** @import { Placement, Pos } from '../../types.js' */

const oneLine = (/** @type {string} */ text) => text.replace(/[\r\n\t]/g, ' ')

// Directions as seen on screen: logical column 0 is on the right.
/** @type {['moveUp' | 'moveDown' | 'moveRight' | 'moveLeft', number, number][]} */
const MOVES = [
  ['moveUp', -1, 0],
  ['moveDown', 1, 0],
  ['moveRight', 0, -1],
  ['moveLeft', 0, 1],
]

/**
 * @param {{
 *   placement: Placement & { pictureAt: Pos },
 *   uploading?: boolean,
 *   uploadStatus?: import('react').ReactNode,
 *   problem?: import('./requireClue').PictureProblem | null,
 *   canMove: (to: Pos) => boolean,
 *   onMove: (to: Pos) => void,
 *   onReplace?: () => void,
 *   onDescribe: (text: string) => void,
 *   onEnter: () => void,
 *   keys: { 'aria-describedby'?: string, 'aria-keyshortcuts'?: string },
 * }} props
 */
export default function PictureFields(props) {
  const { placement, uploading, uploadStatus, problem, canMove, onMove, onReplace, onDescribe, onEnter, keys } = props
  const copy = useAuthorCopy()
  const a = copy.editor
  const { pictureAt, snapshot } = placement
  const described = typeof snapshot.clue === 'string' && hasVisibleText(snapshot.clue)
  return (
    <>
      {problem ? (
        <p className="au-error">{copy.issues.rules[problem.rule](/** @type {any} */ (problem))}</p>
      ) : (
        snapshot.image && (
          <img className="au-picture" src={imageUrl(snapshot.image)} alt={described ? snapshot.clue : a.picture} />
        )
      )}
      <div className="au-bar">
        {onReplace && (
          <button type="button" onClick={onReplace} disabled={uploading} className={BTN_GHOST}>
            {a.replacePicture}
          </button>
        )}
      </div>
      {uploadStatus}
      <div className="au-bar" role="group" aria-label={a.movePicture}>
        {MOVES.map(([key, dr, dc]) => {
          const to = { r: pictureAt.r + dr, c: pictureAt.c + dc }
          return (
            <button
              type="button"
              key={key}
              aria-disabled={!canMove(to)}
              onClick={() => onMove(to)}
              className={BTN_GHOST}
            >
              {a[key]}
            </button>
          )
        })}
      </div>
      {/* No picture to describe, and an upload would discard the text. */}
      {problem?.rule !== 'clue-removed' && (
        <>
          <label className="au-field">
            {a.pictureAlt}
            <input
              value={snapshot.clue}
              dir="rtl"
              lang="he"
              maxLength={MAX_ALT_LENGTH}
              {...keys}
              aria-describedby={cx(!described && 'picture-alt-missing', keys['aria-describedby']) || undefined}
              onChange={(e) => onDescribe(oneLine(e.target.value))}
              onKeyDown={(e) => e.key === 'Enter' && onEnter()}
              className="au-input"
            />
          </label>
          <p className="au-hint">{a.pictureAltHint}</p>
          {described ? null : (
            <p id="picture-alt-missing" className="au-hint au-hint--warn">
              {a.pictureAltMissing}
            </p>
          )}
        </>
      )}
    </>
  )
}
