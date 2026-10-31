// The editor's grid: draws every cell (block, clue halves, answer, empty) right-to-left like the solver.
// Presentational: all edits go out through the callbacks. Drag state lives here since only the grid uses it.

import { useState } from 'react'
import { Arrow } from '../../components/Arrow'
import { cellKey, getCellInfo, layoutClues, normalizeLetter } from '../../boardRender'
import { BORDER, COLORS, GRID_WIDTH, MIN_SLOT_CELL } from './editorStyles'

const idToIndex = (id) => Number(id.slice(1)) - 1

const CellBox = ({ cellProps, style, children }) => (
  // Grid cells are mouse-driven (props are spread, so jsx-a11y can't see the handlers). Q18 revisits.
  <div {...cellProps} style={style}>
    {children}
  </div>
)

function ClueHalf({
  pi,
  n,
  count,
  placement: p,
  isSel,
  split,
  side,
  cellSize,
  editable,
  readOnly,
  onSelect,
  setDragging,
}) {
  const needsPath = p.path.length === 0
  const select = (e) => {
    if (!editable) return
    e.stopPropagation()
    onSelect(pi)
  }
  return (
    // eslint-disable-next-line jsx-a11y/interactive-supports-focus -- tabIndex is intentionally unset when readOnly
    <div
      role="button"
      tabIndex={readOnly ? undefined : 0}
      aria-pressed={isSel}
      aria-label={`Clue ${n + 1} of ${count}: ${p.snapshot.clue || 'empty'}${needsPath ? ' (needs path)' : ''}`}
      title={p.snapshot.clue}
      onClick={select}
      draggable={editable}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('text/plain', String(pi))
        setDragging(pi)
      }}
      onDragEnd={() => setDragging(null)}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), select(e))}
      style={{
        flex: 1,
        minWidth: 0,
        minHeight: 0,
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        direction: 'rtl',
        position: 'relative',
        background: isSel ? COLORS.clueActive : needsPath ? COLORS.pending : undefined,
        boxShadow: isSel && split ? `inset 0 0 0 2px ${COLORS.outline}` : undefined,
        fontSize: `max(7px, calc(${cellSize} * ${split ? 0.17 : 0.22}))`,
        lineHeight: split ? 1 : undefined,
        textAlign: 'center',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        padding: split ? 1 : 3,
        color: p.snapshot.clue ? undefined : COLORS.placeholder,
        fontStyle: p.snapshot.clue ? undefined : 'italic',
        [side ? 'borderLeft' : 'borderTop']: n > 0 ? `1px solid ${COLORS.divider}` : undefined,
      }}
    >
      {p.snapshot.clue || 'clue…'}
      {needsPath && (
        <span
          style={{
            position: 'absolute',
            insetInlineEnd: 2,
            bottom: 0,
            fontSize: `max(6px, calc(${cellSize} * 0.11))`,
            fontStyle: 'normal',
            color: COLORS.needsPath,
          }}
        >
          path?
        </span>
      )}
    </div>
  )
}

function ClueCell({ r, c, here, info, ctx, base, cellProps }) {
  const { draft, cols, readOnly, mode, sel, cellSize, onSelect, onAddSecondClue, setDragging } = ctx
  // Pathless (pending) clues aren't in `analysis`, so only some of the cell's
  // clues may have arrow info; the rest are drawn as tinted halves without one.
  const arrows = new Map((info.type === 'clue' ? info.clues : []).map((cl) => [idToIndex(cl.placement.id), cl]))
  let halves = here.map((i) => ({ i, arrow: arrows.get(i) ?? null }))
  let orientation = halves.length > 1 ? 'stacked' : 'single'
  if (halves.length > 1 && halves.every((h) => h.arrow)) {
    const laid = layoutClues(halves.map((h) => h.arrow))
    orientation = laid.orientation
    halves = laid.clues.map((cl) => ({ i: idToIndex(cl.placement.id), arrow: cl }))
  }
  // The "+ clue" slot sits under the selected clue when its cell has room for a second one.
  const showSlot =
    !readOnly && mode === 'clues' && halves.length === 1 && halves[0].i === sel && GRID_WIDTH / cols >= MIN_SLOT_CELL
  if (showSlot) orientation = 'stacked'
  const split = halves.length > 1 || showSlot
  const side = orientation === 'side'
  const editable = !readOnly && mode === 'clues'
  return (
    <CellBox
      cellProps={cellProps}
      style={{
        ...base,
        background: COLORS.clue,
        display: 'flex',
        flexDirection: side ? 'row' : 'column',
        direction: 'ltr',
      }}
    >
      {halves.map(({ i: pi }, n) => (
        <ClueHalf
          key={pi}
          pi={pi}
          n={n}
          count={halves.length}
          placement={draft.placements[pi]}
          isSel={pi === sel}
          split={split}
          side={side}
          cellSize={cellSize}
          editable={editable}
          readOnly={readOnly}
          onSelect={onSelect}
          setDragging={setDragging}
        />
      ))}
      {showSlot && (
        <button
          type="button"
          aria-label="Add a second clue to this cell"
          onClick={(e) => {
            e.stopPropagation()
            onAddSecondClue({ r, c })
          }}
          style={{
            flex: '0 0 30%',
            minHeight: 0,
            boxSizing: 'border-box',
            border: `1px dashed ${COLORS.slotText}`,
            background: COLORS.slot,
            color: COLORS.slotText,
            fontSize: `max(7px, calc(${cellSize} * 0.15))`,
            cursor: 'pointer',
            padding: 0,
            lineHeight: 1,
          }}
        >
          + clue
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
    </CellBox>
  )
}

function AnswerCell({ info, onPath, order, base, cellProps, cellSize }) {
  const { placement, index } = info.entries[0]
  // Cells hold the regular letter (a crossing may sit mid-word in another answer).
  const raw = [...placement.snapshot.answer][index] ?? ''
  const letter = normalizeLetter(raw) ?? raw
  return (
    <CellBox
      cellProps={cellProps}
      style={{
        ...base,
        background: onPath ? COLORS.path : '#fff',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: `calc(${cellSize} * 0.5)`,
      }}
    >
      {letter}
      {onPath && (
        <span style={{ position: 'absolute', left: '6%', top: '2%', fontSize: '0.3em', color: '#7a7a7a' }}>
          {order}
        </span>
      )}
    </CellBox>
  )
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
  cluesAt,
  canDrop,
  onCellClick,
  onSelect,
  onMoveClue,
  onAddSecondClue,
}) {
  // Drag a clue to another cell (see canDrop/onMoveClue in the editor for the rules).
  const [dragging, setDragging] = useState(null)
  const cellSize = `calc(100cqw / ${cols})`
  const ctx = { draft, cols, readOnly, mode, sel, cellSize, onSelect, onAddSecondClue, setDragging }

  const dropProps = (r, c) =>
    readOnly || mode !== 'clues'
      ? {}
      : {
          onDragOver: (e) => {
            if (dragging != null && canDrop(dragging, r, c)) {
              e.preventDefault()
              e.dataTransfer.dropEffect = 'move'
            }
          },
          onDrop: (e) => {
            e.preventDefault()
            if (dragging != null) onMoveClue(dragging, r, c)
            setDragging(null)
          },
        }

  const renderCell = (r, c) => {
    const k = cellKey(r, c)
    const base = {
      aspectRatio: '1',
      minWidth: 0,
      boxSizing: 'border-box',
      borderLeft: BORDER,
      borderBottom: BORDER,
      cursor: readOnly ? 'default' : 'pointer',
      position: 'relative',
    }
    const cellProps = { onClick: readOnly ? undefined : () => onCellClick(r, c), ...dropProps(r, c) }

    if (draft.cells[r][c].role === 'block')
      return <CellBox key={`${r}-${c}`} cellProps={cellProps} style={{ ...base, background: '#111' }} />

    const info = analysis ? getCellInfo(renderBoard, analysis, r, c, { rtl: true }) : { type: 'empty' }
    const here = cluesAt(r, c)
    if (here.length > 0)
      return (
        <ClueCell key={`${r}-${c}`} r={r} c={c} here={here} info={info} ctx={ctx} base={base} cellProps={cellProps} />
      )

    const onPath = selPathOrder.has(k)
    if (info.type === 'answer')
      return (
        <AnswerCell
          key={`${r}-${c}`}
          info={info}
          onPath={onPath}
          order={selPathOrder.get(k)}
          base={base}
          cellProps={cellProps}
          cellSize={cellSize}
        />
      )
    return (
      <CellBox key={`${r}-${c}`} cellProps={cellProps} style={{ ...base, background: onPath ? COLORS.path : '#fff' }} />
    )
  }

  return (
    <div style={{ position: 'relative', width: 'min(100%, 560px)', containerType: 'inline-size', userSelect: 'none' }}>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
          direction: 'rtl',
          borderTop: BORDER,
          borderRight: BORDER,
        }}
      >
        {Array.from({ length: rows }).map((_, r) => Array.from({ length: cols }).map((_, c) => renderCell(r, c)))}
      </div>
    </div>
  )
}
