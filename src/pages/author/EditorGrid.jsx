// The editor's grid: draws every cell (block, clue halves, answer, empty) right-to-left like the solver.
// Presentational: all edits go out through the callbacks. Drag, keyboard-focus and full-text popup state live
// here since only the grid uses them. In cells mode a mouse drag paints the cells it crosses.
// The grid is one tab stop: arrows move between cells as seen on screen, and
// Enter or Space does what a click on the cell does; F2 goes to the clue fields and Shift+Enter adds a second clue.
// On touch a second clue is added from the clue form, and tapping the selected half of a cell selects the other one.
// The zoom level (.au-gridframe[data-zoom]) sets its width; wide boards scroll sideways inside .au-gridscroll.

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Arrow } from '../../components/Arrow'
import { answerLetters, cellKey, getCellInfo, layoutClues, normalizeLetter, pictureAt } from '../../boardRender'
import { imageUrl } from '../../boardImages'
import { cx } from '../../cx'
import { fitEditorClues } from '../../fitClues'
import { pathShapeOk } from '../../pathRules'
import { useAuthorCopy } from './authorCopy'
import { CluePeek } from './CluePeek'
import { cellsBetween } from './boardCells'
import { useCluePeek } from './useCluePeek'
import { useMediaQuery } from './useMediaQuery'

// The "+ clue" slot is for a mouse, and only while cells are big enough for it.
const MIN_SLOT_CELL = 40
// Below this an empty slot's candidate count is shown as a bare number.
const MIN_WORDS_CELL = 56

// [row, column] steps. The grid is right-to-left, so the left arrow goes to the next column.
const STEPS = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, 1], ArrowRight: [0, -1] }
const clamp = (n, size) => Math.min(size - 1, Math.max(0, n))

const idToIndex = (id) => Number(id.slice(1)) - 1

// Words for screen readers only. Cells and clues are named by their contents, so the visible text stays
// part of each name; the grid itself announces the row and column.
const Spoken = ({ children }) => <span className="lp-sr">{children}</span>

// What a clue half without text shows: the number of bank clues that fit an empty slot, else a placeholder.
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

function ClueHalf({ pi, n, count, placement: p, isSel, editable, onSelect, setDragging, options, inWords }) {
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

// The class and contents of a cell holding one or two clues.
function clueCell({ r, c, here, info, ctx }) {
  const {
    draft,
    readOnly,
    mode,
    sel,
    copy,
    counts,
    inWords,
    roomForSlot,
    touch,
    onSelect,
    onAddSecondClue,
    setDragging,
  } = ctx
  // Pathless (pending) clues aren't in `analysis`, so only some of the cell's
  // clues may have arrow info; the rest are drawn as tinted halves without one.
  const arrows = new Map((info.clues ?? []).map((cl) => [idToIndex(cl.placement.id), cl]))
  let halves = here.map((i) => ({ i, arrow: arrows.get(i) ?? null }))
  let orientation = halves.length > 1 ? 'stacked' : 'single'
  if (halves.length > 1 && halves.every((h) => h.arrow)) {
    const laid = layoutClues(halves.map((h) => h.arrow))
    orientation = laid.orientation
    halves = laid.clues.map((cl) => ({ i: idToIndex(cl.placement.id), arrow: cl }))
  }
  // The "+ clue" slot sits under the selected clue when its cell has room for a second one.
  const editable = !readOnly && mode === 'clues'
  // On touch two targets do not fit in a cell, so there is no slot.
  const showSlot = !touch && editable && halves.length === 1 && halves[0].i === sel && roomForSlot
  if (showSlot) orientation = 'stacked'

  return {
    texts: halves.map(({ i }) => draft.placements[i].snapshot.clue).filter(Boolean),
    kind: cx(
      'au-cell--clue',
      (halves.length > 1 || showSlot) && 'au-cell--split',
      orientation === 'side' && 'au-cell--side'
    ),
    content: (
      <>
        {halves.map(({ i: pi }, n) => (
          <ClueHalf
            key={pi}
            pi={pi}
            n={n}
            count={halves.length}
            placement={draft.placements[pi]}
            isSel={pi === sel}
            editable={editable}
            onSelect={onSelect}
            setDragging={setDragging}
            options={counts?.get(pi)}
            inWords={inWords}
          />
        ))}
        {showSlot && (
          // Mouse only; the keyboard has "Add second clue here" in the clue form.
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.stopPropagation()
              onAddSecondClue({ r, c })
            }}
            className="au-slot"
          >
            <Spoken>{copy.slotLabel}</Spoken>
            <span aria-hidden="true">{copy.slot}</span>
          </button>
        )}
        {halves.map(
          ({ i: pi, arrow }, n) =>
            arrow && (
              <Arrow
                key={pi}
                entry={arrow.arrowDirection}
                turn={arrow.turnDirection}
                slot={n}
                orientation={orientation}
              />
            )
        )}
      </>
    ),
  }
}

// A cell's quarter of its picture. Column 0 of the picture is its right half, as in the grid.
const pictureStyle = (image, r, c) => ({
  backgroundImage: `url("${imageUrl(image.src)}")`,
  backgroundSize: '200% 200%',
  backgroundPosition: `${c === image.c ? '100%' : '0%'} ${r === image.r ? '0%' : '100%'}`,
})

// A quarter of a picture clue. The picture is the clue, so no text is drawn over it, only its answer's arrow.
function pictureCell({ r, c, picture, here, info, ctx }) {
  const { draft, sel, copy, missingPictures } = ctx
  const missing = missingPictures.has(picture.src)
  const selected = draft.placements[sel]
  const isSelected = selected != null && picture.placement === selected
  return {
    kind: cx(
      'au-cell--picture',
      r === picture.r ? 'au-cell--picture-top' : 'au-cell--picture-bottom',
      c === picture.c ? 'au-cell--picture-right' : 'au-cell--picture-left',
      isSelected && 'au-cell--picture-active',
      missing && 'au-cell--picture-missing'
    ),
    style: pictureStyle(picture, r, c),
    content: (
      <>
        <Spoken>
          {copy.picture}
          {missing && `, ${copy.pictureMissing}`}
          {here.length > 0 && draft.placements[here[0]].path.length === 0 && ` ${copy.needsPath}`}
        </Spoken>
        {missing && r === picture.r && c === picture.c && (
          <span aria-hidden="true" className="au-missing">
            !
          </span>
        )}
        {(info.clues ?? []).map((cl) => (
          <Arrow
            key={cl.placement.id}
            entry={cl.arrowDirection}
            turn={cl.turnDirection}
            slot={0}
            orientation="single"
          />
        ))}
      </>
    ),
  }
}

// What one cell is: its class and what is in it.
function describeCell(r, c, ctx) {
  const { draft, analysis, renderBoard, selPathOrder, nextKeys, cluesAt, copy } = ctx
  if (draft.cells[r][c].role === 'block') return { kind: 'au-cell--block', content: <Spoken>{copy.block}</Spoken> }

  const info = analysis ? getCellInfo(renderBoard, analysis, r, c, { rtl: true }) : { type: 'empty' }
  const here = cluesAt(r, c)
  const picture = pictureAt(draft.placements, r, c)
  if (picture) return pictureCell({ r, c, picture, here, info, ctx })
  if (here.length > 0) return clueCell({ r, c, here, info, ctx })

  const order = selPathOrder.get(cellKey(r, c))
  const onPath = order !== undefined
  const step = onPath && (
    <>
      <span aria-hidden="true" className="au-order">
        {order}
      </span>
      <Spoken>, {copy.pathStep(order)}</Spoken>
    </>
  )
  const next = !onPath && ctx.mode === 'clues' && !ctx.readOnly && nextKeys.has(cellKey(r, c))
  if (info.type !== 'answer')
    return {
      kind: cx(onPath && 'au-cell--path', next && 'au-cell--next'),
      content: (
        <>
          <Spoken>{copy.empty}</Spoken>
          {step}
        </>
      ),
    }

  // Cells hold the regular letter (a crossing may sit mid-word in another answer).
  const { placement, index } = info.entries[0]
  const raw = answerLetters(placement.snapshot.answer)[index] ?? ''
  const letter = normalizeLetter(raw) ?? raw
  return {
    kind: cx('au-cell--answer', onPath && 'au-cell--path', next && 'au-cell--next'),
    content: (
      <>
        <Spoken>{letter ? copy.letter : copy.noLetter} </Spoken>
        {letter}
        {step}
      </>
    ),
  }
}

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
  const frame = useRef(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(frame.current)
    return () => observer.disconnect()
  }, [])
  const cellWidth = width / cols
  const inWords = cellWidth >= MIN_WORDS_CELL
  const roomForSlot = cellWidth >= MIN_SLOT_CELL
  const touch = useMediaQuery('(pointer: coarse)')
  const { peek, close: closePeek, cellProps: peekProps, popupProps } = useCluePeek(touch)
  // Drag a clue to another cell (the editor's onMoveClue decides whether it may go there).
  const [dragging, setDragging] = useState(null)
  // Drag a picture by any of its cells; `dr` and `dc` say which, so it lands where it is dropped.
  const [held, setHeld] = useState(null)
  const landing = (r, c) => ({ r: r - held.dr, c: c - held.dc })
  const dragProps = (r, c) => {
    const picture = !readOnly && mode !== 'cells' && pictureAt(draft.placements, r, c)
    if (!picture) return {}
    return {
      draggable: true,
      onDragStart: (e) => {
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('text/plain', picture.src)
        const index = draft.placements.indexOf(picture.placement)
        setHeld({ index, dr: r - picture.r, dc: c - picture.c })
      },
      onDragEnd: () => setHeld(null),
    }
  }
  // A paint stroke. It gives every cell the role its first one does not have, once the pointer reaches a
  // second cell, so a plain click still toggles. Mouse only: a finger drag scrolls the grid.
  const stroke = useRef(null) // { from, last, role, down, painted }
  useEffect(() => {
    const end = () => {
      if (stroke.current) stroke.current.down = false
    }
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    return () => {
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
    }
  }, [])
  const paintProps = (r, c) => {
    if (readOnly) return {}
    return {
      onPointerDown: (e) => {
        stroke.current = null
        if (mode !== 'cells' || e.pointerType !== 'mouse' || e.button !== 0 || !canPaint(r, c)) return
        const role = draft.cells[r][c].role === 'block' ? 'open' : 'block'
        stroke.current = { from: { r, c }, last: { r, c }, role, down: true, painted: false }
      },
      onPointerEnter: (e) => {
        const s = stroke.current
        if (mode !== 'cells' || !s?.down || !(e.buttons & 1)) return
        const crossed = cellsBetween(s.last, { r, c })
        onPaint(s.painted ? crossed : [s.from, ...crossed], s.role)
        s.last = { r, c }
        s.painted = true
      },
      // A drag back to its first cell ends in a click there, which would undo the paint.
      onClick: () => {
        const s = stroke.current
        stroke.current = null
        if (s?.painted && s.from.r === r && s.from.c === c) return
        onCellClick(r, c)
      },
    }
  }
  // The one cell in the tab order; it follows focus.
  const [active, setActive] = useState({ r: 0, c: 0 })
  const at = { r: clamp(active.r, rows), c: clamp(active.c, cols) }

  // Focus stays on the cell while Enter switches between its two clues, so say which one is selected.
  const selected = draft.placements[sel]
  const inCell = selected ? cluesAt(selected.clueCellPos.r, selected.clueCellPos.c) : []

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

  function onKeyDown(e) {
    const cell = e.target.closest('[data-cell]')
    if (!cell || e.altKey || e.ctrlKey || e.metaKey) return
    const [r, c] = cell.dataset.cell.split('-').map(Number)
    const step = { ...STEPS, Home: [0, -cols], End: [0, cols] }[e.key]
    if (step) {
      e.preventDefault()
      const next = `${clamp(r + step[0], rows)}-${clamp(c + step[1], cols)}`
      e.currentTarget.querySelector(`[data-cell="${next}"]`).focus()
    } else if (e.key === 'F2') {
      e.preventDefault()
      onEditClue(r, c)
    } else if ((e.key === 'Enter' || e.key === ' ') && e.target === cell) {
      e.preventDefault()
      if (readOnly) return
      const second =
        e.key === 'Enter' &&
        e.shiftKey &&
        mode === 'clues' &&
        !pictureAt(draft.placements, r, c) &&
        cluesAt(r, c).length === 1
      if (second) onAddSecondClue({ r, c })
      else onCellClick(r, c)
    }
  }

  // Every cell takes a dragged clue or picture, so that the editor can say why one cannot go there. Other drags,
  // such as files, are not accepted.
  const dropProps = (r, c) =>
    readOnly || mode === 'cells'
      ? {}
      : {
          onDragOver: (e) => {
            if (held || dragging != null) {
              e.preventDefault()
              e.dataTransfer.dropEffect = 'move'
            }
          },
          onDrop: (e) => {
            e.preventDefault()
            if (held) onMovePicture(held.index, landing(r, c))
            else if (dragging != null) onMoveClue(dragging, r, c)
            setHeld(null)
            setDragging(null)
          },
        }

  const clashAt = new Map(clashes.map((clash) => [cellKey(clash.cell.r, clash.cell.c), clash.sides]))

  // One element per position whatever it holds, so focus stays put when a cell changes kind.
  const renderCell = (r, c) => {
    const { kind, content, style } = describeCell(r, c, ctx)
    const clash = clashAt.get(cellKey(r, c))
    const { onFocus, onBlur, onPointerMove, onPointerLeave } = peekProps(r, c)
    const cellProps = {
      onBlur,
      onPointerMove,
      onPointerLeave,
      ...paintProps(r, c),
      ...dragProps(r, c),
      ...dropProps(r, c),
    }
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
        {flash?.cell.r === r && flash.cell.c === c && <span key={flash.n} aria-hidden="true" className="au-flash" />}
      </div>
    )
  }

  // The grid may have shrunk past the cell, or the clue may have lost its text.
  const peeked = peek?.cell.isConnected ? describeCell(peek.r, peek.c, ctx).texts : null

  return (
    <div>
      {/* A press starts a click, a drag or a paint stroke, and the popup would be in the way. */}
      <div className="au-gridscroll" dir="rtl" onPointerDown={closePeek} onDragStart={closePeek}>
        <div ref={frame} className="au-gridframe" data-zoom={zoom} style={{ '--cols': cols, '--rows': rows }}>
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
        <CluePeek cell={peek.cell} by={peek.by} texts={peeked} onClose={closePeek} {...popupProps} />
      )}
      <p className="lp-sr" aria-live="polite">
        {selected && copy.selected(sel + 1, inCell.indexOf(sel) + 1, inCell.length)}
      </p>
      {/* A bare number doesn't say what it counts, and on touch there is nothing to hover. */}
      {!inWords && counts?.size > 0 && <p className="au-hint">{copy.countLegend}</p>}
      <p id={keysId} className="au-hint au-keys">
        {copy.note}
      </p>
    </div>
  )
}
