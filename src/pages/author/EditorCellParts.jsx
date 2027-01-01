// @ts-check
// The parts of an editor grid cell: words for screen readers, one clue's half of a clue cell, and the marks on top.

import { cx } from '../../cx'
import { pathShapeOk } from '../../pathRules'
import { useAuthorCopy } from './authorCopy'

/** @import { Placement } from '../../types.js' */
/** @import { Side } from './crossings.js' */
/** @import { Flash } from './useEditorFocus.js' */

// Words for screen readers only. Cells and clues are named by their contents, so the visible text stays
// part of each name; the grid itself announces the row and column.
export const Spoken = (/** @type {{ children: import('react').ReactNode }} */ { children }) => (
  <span className="lp-sr">{children}</span>
)

// What a clue half without text shows: the number of bank clues that fit an empty slot, else a placeholder.
/** @param {{ options?: number, inWords: boolean }} props */
function NoText({ options, inWords }) {
  const a = useAuthorCopy().grid
  const known = options !== undefined
  return (
    <>
      <Spoken>
        {a.noText}
        {known && !inWords && `, ${a.options(options)}`}
      </Spoken>
      {known && inWords ? (
        <span>
          <Spoken>, </Spoken>
          {a.options(options)}
        </span>
      ) : (
        <span aria-hidden="true">{known ? options : a.cluePlaceholder}</span>
      )}
    </>
  )
}

/**
 * @typedef {{
 *   pi: number,
 *   n: number,
 *   count: number,
 *   placement: Placement,
 *   isSel: boolean,
 *   editable: boolean,
 *   onSelect: (i: number) => void,
 *   setDragging: (i: number | null) => void,
 *   options?: number,
 *   inWords: boolean,
 * }} ClueHalfProps
 */

/** @param {ClueHalfProps} props */
export function ClueHalf({ pi, n, count, placement: p, isSel, editable, onSelect, setDragging, options, inWords }) {
  const a = useAuthorCopy().grid
  const needsPath = p.path.length === 0
  const badShape = !needsPath && !pathShapeOk(p.clueCellPos, p.path)
  const text = p.snapshot.clue
  return (
    // Not a tab stop: a click focuses the grid cell around it, and the grid handles its keys.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/interactive-supports-focus
    <div
      role="button"
      aria-pressed={isSel}
      onClick={(e) => {
        if (!editable) return
        // The selected half of a shared cell: the cell's click switches to the other clue, as Enter does.
        if (isSel && count > 1) return
        e.stopPropagation()
        onSelect(pi)
      }}
      draggable={editable}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('text/plain', String(pi))
        setDragging(pi)
      }}
      onDragEnd={() => setDragging(null)}
      className={cx(
        'au-clue',
        (needsPath || badShape) && 'au-clue--pending',
        isSel && 'au-clue--active',
        !text && 'au-clue--empty'
      )}
    >
      <Spoken>{a.clueOf(n + 1, count)} </Spoken>
      {text ? <span className="au-clue__text">{text}</span> : <NoText options={options} inWords={inWords} />}
      {badShape && (
        <>
          <Spoken> {a.badShape}</Spoken>
          <span aria-hidden="true" className="au-clue__nopath">
            {a.badShape}
          </span>
        </>
      )}
      {needsPath && (
        <>
          <Spoken> {a.needsPath}</Spoken>
          <span aria-hidden="true" className="au-clue__nopath">
            {a.pathMissing}
          </span>
        </>
      )}
    </div>
  )
}

// Drawn over whatever the cell holds: a crossing conflict, and the flash that points at the cell.
/** @param {{ clash?: Side[], flash: Flash | null }} props */
export function CellMarks({ clash, flash }) {
  const copy = useAuthorCopy().grid
  return (
    <>
      {clash && (
        <>
          <span aria-hidden="true" className="au-conflict">
            !
          </span>
          {/* The earlier clue's letter is the one the cell shows. */}
          <Spoken>, {copy.conflict(clash[1].letter, clash[0].letter)}</Spoken>
        </>
      )}
      {/* A new key restarts the animation. */}
      {flash && <span key={flash.n} aria-hidden="true" className="au-flash" />}
    </>
  )
}
