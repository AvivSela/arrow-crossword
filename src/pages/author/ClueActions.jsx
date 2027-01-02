// @ts-check
// The bar under the clue form: its path, deleting it, the cell's other clue and closing the form.

import { MAX_CLUES_PER_CELL } from '../../boardRender'
import { cx } from '../../cx'
import { useAuthorCopy } from './authorCopy'
import { BTN_GHOST } from './ui'

/** @import { ClueFormProps } from './ClueForm' */

/**
 * @typedef {Pick<ClueFormProps, 'onClearPath' | 'finished' | 'extending' | 'onToggleExtend' | 'onDelete' |
 *   'sharedCell' | 'onAddSecond' | 'otherClueRef' | 'onOtherClue' | 'onDone'> & {
 *   deleteButton: import('react').RefObject<HTMLButtonElement | null>,
 *   onPicture: boolean,
 * }} ClueActionsProps
 */

/** @param {ClueActionsProps} props */
export default function ClueActions(props) {
  const { onClearPath, finished, extending, onToggleExtend, deleteButton, onDelete } = props
  const { onPicture, sharedCell, onAddSecond, otherClueRef, onOtherClue, onDone } = props
  const { form: a } = useAuthorCopy()
  const action = (/** @type {string} */ label, /** @type {() => void} */ onClick) => (
    <button type="button" onClick={onClick} className={BTN_GHOST}>
      {label}
    </button>
  )
  return (
    <>
      <div className="au-bar">
        {action(a.clearPath, onClearPath)}
        {finished && (
          <button
            type="button"
            aria-pressed={extending}
            onClick={onToggleExtend}
            className={cx(BTN_GHOST, 'au-toggle')}
          >
            {a.extendPath}
          </button>
        )}
        {/* Keeps focus where it is: Safari reports no target for the blur a tapped button causes. */}
        <button
          type="button"
          ref={deleteButton}
          onMouseDown={(e) => e.preventDefault()}
          onClick={onDelete}
          className={BTN_GHOST}
        >
          {a.deleteClue}
        </button>
        {!onPicture && sharedCell.length < MAX_CLUES_PER_CELL && action(a.addSecond, onAddSecond)}
        {sharedCell.length > 1 && (
          <button type="button" ref={otherClueRef} onClick={onOtherClue} className={BTN_GHOST}>
            {a.otherClue}
          </button>
        )}
        {action(a.done, onDone)}
      </div>
      {sharedCell.length >= MAX_CLUES_PER_CELL && <span className="au-hint">{a.cellFull}</span>}
    </>
  )
}
