// @ts-check
// The editor's grid, right-to-left like the solver. Presentational: all edits go out through the callbacks.
// It is one tab stop, and arrows move between cells as seen on screen. On touch a second clue is added from the
// clue form, and tapping the selected half of a cell selects the other one.
// The zoom level (.au-gridframe[data-zoom]) sets its width; wide boards scroll sideways inside .au-gridscroll.

import { useId, useState } from 'react'
import { cellKey, pictureAt } from '../../boardRender'
import { cx } from '../../cx'
import { fitEditorClues } from '../../fitClues'
import { useAuthorCopy } from './authorCopy'
import { CluePeek } from './CluePeek'
import { describeCell } from './describeCell'
import { CellMarks } from './EditorCellParts'
import { clamp, editorKey } from './editorKeys'
import { useCluePeek } from './useCluePeek'
import { useGridDrag } from './useGridDrag'
import { useGridWidth } from './useGridWidth'
import { useMediaQuery } from './useMediaQuery'
import { usePaintStroke } from './usePaintStroke'

// The "+ clue" slot is for a mouse, and only while cells are big enough for it.
const MIN_SLOT_CELL = 40
// Below this an empty slot's candidate count is shown as a bare number.
const MIN_WORDS_CELL = 56

/** @import { Draft } from '../../types.js' */
/** @import { CellContext } from './describeCell.jsx' */
/** @import { BoardChecks } from './useBoardChecks.js' */
/** @import { Peek } from './useCluePeek.js' */
/** @import { EditorActions } from './useEditorActions.js' */
/** @import { EditorFocus } from './useEditorFocus.js' */
/** @import { EditorMode } from './useEditorSelection.js' */

/**
 * @typedef {Pick<BoardChecks, 'analysis' | 'renderBoard' | 'selPathOrder' | 'nextKeys' | 'counts' | 'clashes'> & {
 *   draft: Draft,
 *   rows: number,
 *   cols: number,
 *   readOnly: boolean,
 *   mode: EditorMode,
 *   sel: number | null,
 *   missingPictures: Set<string | undefined>,
 *   cluesAt: EditorActions['cluesAt'],
 *   onCellClick: EditorActions['clickCell'],
 *   canPaint: EditorActions['canPaint'],
 *   onPaint: EditorActions['paintCells'],
 *   onSelect: EditorActions['pickInGrid'],
 *   onMoveClue: (i: number, r: number, c: number) => unknown,
 *   onMovePicture: EditorActions['movePicture'],
 *   onAddSecondClue: EditorActions['addSecondClue'],
 *   flash: EditorFocus['flash'],
 *   onEditClue: EditorActions['editClue'],
 *   zoom: EditorFocus['zoom'],
 * }} EditorGridProps
 */

/** @param {EditorGridProps} props */
export default function EditorGrid({
  draft,
  rows,
  cols,
  readOnly,
  mode,
  sel,
  analysis,
  renderBoard,
  selPathOrder,
  nextKeys,
  counts,
  missingPictures,
  cluesAt,
  onCellClick,
  canPaint,
  onPaint,
  onSelect,
  onMoveClue,
  onMovePicture,
  onAddSecondClue,
  flash,
  clashes,
  onEditClue,
  zoom,
}) {
  const copy = useAuthorCopy().grid
  const keysId = useId()
  // What fits in a cell follows its real width, which the zoom level and the window set.
  const [frame, width] = useGridWidth()
  const cellWidth = width / cols
  const inWords = cellWidth >= MIN_WORDS_CELL
  const roomForSlot = cellWidth >= MIN_SLOT_CELL
  const touch = useMediaQuery('(pointer: coarse)')
  const { peek, close: closePeek, cellProps: peekProps, popupProps } = useCluePeek(touch)
  const { setDragging, dragProps, dropProps } = useGridDrag({ draft, readOnly, mode, onMoveClue, onMovePicture })
  const paintProps = usePaintStroke({ draft, readOnly, mode, canPaint, onPaint, onCellClick })
  // The one cell in the tab order; it follows focus.
  const [active, setActive] = useState({ r: 0, c: 0 })
  const at = { r: clamp(active.r, rows), c: clamp(active.c, cols) }

  // Focus stays on the cell while Enter switches between its two clues, so say which one is selected.
  // A null `sel` finds nothing, hence its casts and the wider element type of `inCell`.
  const selected = draft.placements[/** @type {number} */ (sel)]
  /** @type {(number | null)[]} */
  const inCell = selected ? cluesAt(selected.clueCellPos.r, selected.clueCellPos.c) : []

  /** @type {CellContext} */
  const ctx = {
    draft,
    readOnly,
    mode,
    sel,
    analysis,
    renderBoard,
    selPathOrder,
    nextKeys,
    cluesAt,
    copy,
    counts,
    inWords,
    roomForSlot,
    touch,
    missingPictures,
    onSelect,
    onAddSecondClue,
    setDragging,
  }

  /** @param {import('react').KeyboardEvent<HTMLDivElement>} e */
  function onKeyDown(e) {
    const cell = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (e.target).closest('[data-cell]'))
    if (!cell) return
    const [r, c] = /** @type {string} */ (cell.dataset.cell).split('-').map(Number)
    const oneClue = !pictureAt(draft.placements, r, c) && cluesAt(r, c).length === 1
    const action = editorKey(e, { r, c, rows, cols, onCell: e.target === cell, readOnly, mode, oneClue })
    if (!action) return
    e.preventDefault()
    if (action.type === 'move')
      /** @type {HTMLElement} */ (e.currentTarget.querySelector(`[data-cell="${action.r}-${action.c}"]`)).focus()
    else if (action.type === 'edit') onEditClue(r, c)
    else if (action.type === 'second') onAddSecondClue({ r, c })
    else if (action.type === 'click') onCellClick(r, c)
  }

  const clashAt = new Map(clashes.map((clash) => [cellKey(clash.cell.r, clash.cell.c), clash.sides]))

  // One element per position whatever it holds, so focus stays put when a cell changes kind.
  const renderCell = (/** @type {number} */ r, /** @type {number} */ c) => {
    const { kind, content, style } = describeCell(r, c, ctx)
    const clash = clashAt.get(cellKey(r, c))
    const { onFocus, ...peekHandlers } = peekProps(r, c)
    const cellProps = { ...peekHandlers, ...paintProps(r, c), ...dragProps(r, c), ...dropProps(r, c) }
    return (
      <div
        key={c}
        role="gridcell"
        data-cell={`${r}-${c}`}
        tabIndex={r === at.r && c === at.c ? 0 : -1}
        className={cx('au-cell', kind, clash && 'au-cell--conflict')}
        style={style}
        onFocus={(e) => {
          setActive({ r, c })
          onFocus(e)
        }}
        {...cellProps}
      >
        {content}
        <CellMarks clash={clash} flash={flash?.cell.r === r && flash.cell.c === c ? flash : null} />
      </div>
    )
  }

  // The grid may have shrunk past the cell, or the clue may have lost its text.
  // Typed as present: `peeked?.length` covers the null, and texts come only with a peek.
  const peeked = /** @type {string[]} */ (peek?.cell.isConnected ? describeCell(peek.r, peek.c, ctx).texts : null)

  return (
    <div>
      {/* A press starts a click, a drag or a paint stroke, and the popup would be in the way. */}
      <div className="au-gridscroll" dir="rtl" onPointerDown={closePeek} onDragStart={closePeek}>
        <div
          ref={frame}
          className="au-gridframe"
          data-zoom={zoom}
          style={/** @type {import('react').CSSProperties} */ ({ '--cols': cols, '--rows': rows })}
        >
          {/* eslint-disable-next-line jsx-a11y/interactive-supports-focus -- the cells hold the focus (roving tabindex) */}
          <div
            ref={fitEditorClues}
            role="grid"
            aria-label={copy.label}
            aria-describedby={keysId}
            aria-keyshortcuts="F2"
            aria-readonly={readOnly}
            className="au-grid"
            onKeyDown={onKeyDown}
          >
            {Array.from({ length: rows }, (_, r) => (
              <div role="row" key={r} className="au-gridrow">
                {Array.from({ length: cols }, (_, c) => renderCell(r, c))}
              </div>
            ))}
          </div>
        </div>
      </div>
      {peeked?.length > 0 && (
        <CluePeek
          cell={/** @type {Peek} */ (peek).cell}
          by={/** @type {Peek} */ (peek).by}
          texts={peeked}
          onClose={closePeek}
          {...popupProps}
        />
      )}
      <p className="lp-sr" aria-live="polite">
        {selected && copy.selected(/** @type {number} */ (sel) + 1, inCell.indexOf(sel) + 1, inCell.length)}
      </p>
      {/* A bare number doesn't say what it counts, and on touch there is nothing to hover. */}
      {!inWords && /** @type {number} */ (counts?.size) > 0 && <p className="au-hint">{copy.countLegend}</p>}
      <p id={keysId} className="au-hint au-keys">
        {copy.note}
      </p>
    </div>
  )
}
