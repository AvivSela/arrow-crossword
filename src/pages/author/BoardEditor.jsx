// The board editing UI: grid, mode toggle, size/id/title fields, clue form and
// the live validation list. Controlled: `value` is the draft object and
// `onChange(nextDraft)` replaces it. It knows nothing about storage, routing or
// files; the page around it owns those. `children` render under the validation
// list (the page puts its action buttons there). `readOnly` still draws the grid
// and the validation list but disables every editing control and click handler.
// Optional clue bank props (the server-backed draft page passes them, /author/local does not):
// `bank` (rows { id, clue, answer, archived_at }) enables the picker, `onCommitClue({ clue, answer })`
// (async, resolves { data: row } or { error }) saves a typed pair to the bank, and `requireClueId`
// makes an uncommitted placement a validation error. Without them it edits plain snapshots.

import { useEffect, useMemo, useRef, useState } from 'react'
import { Arrow } from '../../components/Arrow'
import {
  analyzeBoard,
  cellKey,
  getCellInfo,
  isAdjacent,
  layoutClues,
  MAX_CLUES_PER_CELL,
  MAX_SIZE,
  normalizeLetter,
} from '../../boardRender'
import { validateBoard } from '../../validateBoard'
import { toBoardRow } from '../../boardSql'
import { checkClueInput, filterClues } from '../../clueBankRules'
import { blankCells } from './boardCells'

const BORDER = '1px solid #1a1a1a'
const COLORS = {
  path: '#FFF3B0',
  active: '#FFD54F',
  clue: '#E4EDF2',
  clueActive: '#C3D9E6',
  pending: '#F6D6A8',
  outline: '#1565C0',
  divider: '#9AA7B0',
  placeholder: '#6B7780',
  slot: '#EEF4F7',
  slotText: '#4A5A66',
  needsPath: '#8A5A00',
}
// Cells narrower than this (px, at the 560px grid width) are too small to tap an in-cell "+ clue" slot.
const MIN_SLOT_CELL = 40
const GRID_WIDTH = 560
const BUTTON = {
  fontSize: 14,
  padding: '4px 10px',
  borderRadius: 6,
  border: '1px solid #1a1a1a',
  cursor: 'pointer',
  color: '#1a1a1a',
  background: '#fff',
}
const INPUT = {
  fontSize: 16,
  padding: '4px 8px',
  borderRadius: 6,
  border: '1px solid #1a1a1a',
  boxSizing: 'border-box',
}

// Applies on blur/Enter rather than per keystroke: clearing the field to retype
// a size would otherwise pass through 0 -> 1 and drop every placement outside it.
function SizeInput({ label, value, onCommit, disabled }) {
  const [text, setText] = useState(String(value))
  const [seen, setSeen] = useState(value)
  // Re-sync the field when the prop changes (adjusting state during render, not in an effect).
  if (seen !== value) {
    setSeen(value)
    setText(String(value))
  }
  const commit = () => {
    const n = Number(text)
    if (Number.isInteger(n) && n >= 1 && n !== value) onCommit(n)
    else setText(String(value))
  }
  return (
    <label>
      {label}{' '}
      <input
        type="number"
        min={1}
        max={MAX_SIZE}
        value={text}
        disabled={disabled}
        style={{ ...INPUT, width: 64 }}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
      />
    </label>
  )
}

const samePos = (a, b) => a.r === b.r && a.c === b.c

export default function BoardEditor({
  value: draft,
  onChange,
  readOnly = false,
  bank,
  onCommitClue,
  requireClueId = false,
  children,
}) {
  const [mode, setMode] = useState('clues')
  const [sel, setSel] = useState(null) // index into draft.placements

  // The selection indexes into this draft's placements, so drop it when the draft
  // is replaced from outside (import, new board) rather than by our own edits.
  const lastEmitted = useRef(draft)
  useEffect(() => {
    if (draft !== lastEmitted.current) setSel(null)
    lastEmitted.current = draft
  }, [draft])
  const emit = (next) => {
    lastEmitted.current = next
    onChange(next)
  }

  // Typing in the clue form unlinks the placement (it becomes pending); leaving a field or
  // pressing Enter with both fields valid commits the pair to the bank and links it. The old
  // bank entry is never touched. The commit applies only if the placement still holds that text.
  const [commitError, setCommitError] = useState('')
  const [committing, setCommitting] = useState(false)
  const inFlight = useRef(new Set())
  const unlink = ({ clueId, ...rest }) => rest
  const editSnapshot = (i, field, text) => {
    setCommitError('')
    patch(i, (p) => ({ ...unlink(p), snapshot: { ...p.snapshot, [field]: text } }))
  }
  const pick = (i, entry) => {
    setCommitError('')
    patch(i, (p) => ({ ...p, snapshot: { clue: entry.clue, answer: entry.answer }, clueId: entry.id }))
  }
  async function commit(i) {
    const p = draft.placements[i]
    if (readOnly || !onCommitClue || !p || p.clueId != null) return
    const ok = checkClueInput(p.snapshot)
    if (ok.error) return
    const key = `${i}:${ok.clue}\u0000${ok.answer}`
    if (inFlight.current.has(key)) return
    inFlight.current.add(key)
    setCommitting(true)
    setCommitError('')
    const { data, error } = await onCommitClue({ clue: ok.clue, answer: ok.answer })
    inFlight.current.delete(key)
    setCommitting(inFlight.current.size > 0)
    if (error) {
      setCommitError(error.message)
      return
    }
    const latest = lastEmitted.current
    const now = latest.placements[i]
    if (
      !now ||
      now.clueId != null ||
      !(now.snapshot.clue.trim() === ok.clue && now.snapshot.answer.trim() === ok.answer)
    )
      return
    emit({
      ...latest,
      placements: latest.placements.map((q, j) =>
        j === i ? { ...q, snapshot: { clue: data.clue, answer: data.answer }, clueId: data.id } : q
      ),
    })
  }
  const [pickQuery, setPickQuery] = useState('')

  const { rows, cols } = draft
  const board = useMemo(() => toBoardRow(draft), [draft])
  const { errors, warnings } = useMemo(() => validateBoard(board, { requireClueId }), [board, requireClueId])

  // analyzeBoard/getCellInfo throw on malformed data (e.g. an imported board),
  // so fall back to a plain grid. Placements without a path yet are drawn by hand.
  const { analysis, renderBoard } = useMemo(() => {
    const withPath = { ...board, placements: board.placements.filter((p) => p.path.length > 0) }
    try {
      const a = analyzeBoard(withPath)
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) getCellInfo(withPath, a, r, c, { rtl: true })
      return { analysis: a, renderBoard: withPath }
    } catch {
      return { analysis: null, renderBoard: withPath }
    }
  }, [board, rows, cols])

  const pathKeys = useMemo(
    () => new Set(board.placements.flatMap((p) => p.path.map((q) => cellKey(q.r, q.c)))),
    [board]
  )
  const selected = sel != null ? draft.placements[sel] : null
  const selPathOrder = useMemo(
    () => new Map((selected?.path ?? []).map((q, i) => [cellKey(q.r, q.c), i + 1])),
    [selected]
  )

  const idToIndex = (id) => Number(id.slice(1)) - 1
  const cluesAt = (r, c) => draft.placements.flatMap((p, i) => (samePos(p.clueCellPos, { r, c }) ? [i] : []))
  const sharedCell = selected ? cluesAt(selected.clueCellPos.r, selected.clueCellPos.c) : []
  const patch = (i, fn) => emit({ ...draft, placements: draft.placements.map((p, j) => (j === i ? fn(p) : p)) })

  function clickCell(r, c) {
    if (readOnly) return
    if (mode === 'cells') {
      emit({
        ...draft,
        cells: draft.cells.map((row, rr) =>
          row.map((cell, cc) => (rr === r && cc === c ? { role: cell.role === 'block' ? 'open' : 'block' } : cell))
        ),
      })
      return
    }
    if (draft.cells[r][c].role === 'block') return

    const here = cluesAt(r, c)
    if (selected) {
      const last = selected.path[selected.path.length - 1]
      if (last && samePos(last, { r, c })) {
        patch(sel, (p) => ({ ...p, path: p.path.slice(0, -1) }))
        return
      }
      const from = last ?? selected.clueCellPos
      if (isAdjacent(from, { r, c }) && !selected.path.some((q) => samePos(q, { r, c })) && here.length === 0) {
        patch(sel, (p) => ({ ...p, path: [...p.path, { r, c }] }))
        return
      }
    }
    if (here.length > 0) {
      setSel(here.length > 1 && here[0] === sel ? here[1] : here[0])
      return
    }
    if (!pathKeys.has(cellKey(r, c))) {
      emit({
        ...draft,
        placements: [...draft.placements, { clueCellPos: { r, c }, path: [], snapshot: { clue: '', answer: '' } }],
      })
      setSel(draft.placements.length)
    }
  }

  // Drag a clue to another cell. The target must be an open cell outside every
  // path with room for one more clue. The path is kept only if it still starts
  // next to the new clue cell, otherwise it is cleared so the author redraws it.
  const [dragging, setDragging] = useState(null)
  const canDrop = (pi, r, c) => {
    const p = draft.placements[pi]
    if (!p || draft.cells[r][c].role === 'block' || pathKeys.has(cellKey(r, c))) return false
    if (samePos(p.clueCellPos, { r, c })) return false
    return cluesAt(r, c).length < MAX_CLUES_PER_CELL
  }
  function moveClue(pi, r, c) {
    if (readOnly || mode !== 'clues' || !canDrop(pi, r, c)) return
    patch(pi, (p) => ({
      ...p,
      clueCellPos: { r, c },
      path: p.path.length > 0 && isAdjacent({ r, c }, p.path[0]) ? p.path : [],
    }))
    setSel(pi)
  }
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
            if (dragging != null) moveClue(dragging, r, c)
            setDragging(null)
          },
        }

  function addSecondClue(pos) {
    if (readOnly || cluesAt(pos.r, pos.c).length >= MAX_CLUES_PER_CELL) return
    emit({
      ...draft,
      placements: [
        ...draft.placements,
        { clueCellPos: { r: pos.r, c: pos.c }, path: [], snapshot: { clue: '', answer: '' } },
      ],
    })
    setSel(draft.placements.length)
    focusClueInput.current = true
  }

  // After adding a clue, move focus to its text field so the author can type at once.
  const clueInput = useRef(null)
  const focusClueInput = useRef(false)
  useEffect(() => {
    if (focusClueInput.current && clueInput.current) {
      focusClueInput.current = false
      clueInput.current.focus()
    }
  }, [sel, draft])

  function resize(nextRows, nextCols) {
    const rr = Math.min(MAX_SIZE, Math.max(1, nextRows || 1))
    const cc = Math.min(MAX_SIZE, Math.max(1, nextCols || 1))
    const inside = (p) => p.r < rr && p.c < cc
    emit({
      ...draft,
      rows: rr,
      cols: cc,
      cells: blankCells(rr, cc, draft.cells),
      placements: draft.placements.filter((p) => inside(p.clueCellPos) && p.path.every(inside)),
    })
    setSel(null)
  }

  function removeSelected() {
    emit({ ...draft, placements: draft.placements.filter((_, i) => i !== sel) })
    setSel(null)
  }

  const cellSize = `calc(100cqw / ${cols})`
  const letterCount = selected ? [...selected.snapshot.answer.replace(/\s/g, '')].length : 0

  const renderGrid = () =>
    Array.from({ length: rows }).map((_, r) =>
      Array.from({ length: cols }).map((_, c) => {
        const key = `${r}-${c}`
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
        const onClick = readOnly ? undefined : () => clickCell(r, c)

        if (draft.cells[r][c].role === 'block')
          // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- grid cell is mouse-driven; keyboard input goes through the editor key handler. Q18 revisits.
          return <div key={key} onClick={onClick} {...dropProps(r, c)} style={{ ...base, background: '#111' }} />

        const info = analysis ? getCellInfo(renderBoard, analysis, r, c, { rtl: true }) : { type: 'empty' }

        const here = cluesAt(r, c)
        if (here.length > 0) {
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
            !readOnly &&
            mode === 'clues' &&
            halves.length === 1 &&
            halves[0].i === sel &&
            GRID_WIDTH / cols >= MIN_SLOT_CELL
          if (showSlot) orientation = 'stacked'
          const split = halves.length > 1 || showSlot
          const side = orientation === 'side'
          return (
            // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- grid cell is mouse-driven; keyboard input goes through the editor key handler. Q18 revisits.
            <div
              key={key}
              onClick={onClick}
              {...dropProps(r, c)}
              style={{
                ...base,
                background: COLORS.clue,
                display: 'flex',
                flexDirection: side ? 'row' : 'column',
                direction: 'ltr',
              }}
            >
              {halves.map(({ i: pi }, n) => {
                const p = draft.placements[pi]
                const isSel = pi === sel
                const needsPath = p.path.length === 0
                const select = (e) => {
                  if (readOnly || mode !== 'clues') return
                  e.stopPropagation()
                  setSel(pi)
                }
                return (
                  // eslint-disable-next-line jsx-a11y/interactive-supports-focus -- tabIndex is intentionally unset when readOnly
                  <div
                    key={pi}
                    role="button"
                    tabIndex={readOnly ? undefined : 0}
                    aria-pressed={isSel}
                    aria-label={`Clue ${n + 1} of ${halves.length}: ${p.snapshot.clue || 'empty'}${needsPath ? ' (needs path)' : ''}`}
                    title={p.snapshot.clue}
                    onClick={select}
                    draggable={!readOnly && mode === 'clues'}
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
              })}
              {showSlot && (
                <button
                  type="button"
                  aria-label="Add a second clue to this cell"
                  onClick={(e) => {
                    e.stopPropagation()
                    addSecondClue({ r, c })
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
            </div>
          )
        }

        if (info.type === 'answer') {
          const { placement, index } = info.entries[0]
          // Cells hold the regular letter (a crossing may sit mid-word in another answer).
          const raw = [...placement.snapshot.answer][index] ?? ''
          const letter = normalizeLetter(raw) ?? raw
          return (
            // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- grid cell is mouse-driven; keyboard input goes through the editor key handler. Q18 revisits.
            <div
              key={key}
              onClick={onClick}
              {...dropProps(r, c)}
              style={{
                ...base,
                background: selPathOrder.has(k) ? COLORS.path : '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: `calc(${cellSize} * 0.5)`,
              }}
            >
              {letter}
              {selPathOrder.has(k) && (
                <span style={{ position: 'absolute', left: '6%', top: '2%', fontSize: '0.3em', color: '#7a7a7a' }}>
                  {selPathOrder.get(k)}
                </span>
              )}
            </div>
          )
        }

        return (
          // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- grid cell is mouse-driven; keyboard input goes through the editor key handler. Q18 revisits.
          <div
            key={key}
            onClick={onClick}
            {...dropProps(r, c)}
            style={{ ...base, background: selPathOrder.has(k) ? COLORS.path : '#fff' }}
          />
        )
      })
    )

  const disabledBtn = readOnly ? { opacity: 0.5, cursor: 'not-allowed' } : null

  return (
    <div
      style={{ padding: 16, display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start', color: '#1a1a1a' }}
    >
      <div style={{ flex: '1 1 320px', maxWidth: 560, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            disabled={readOnly}
            onClick={() => setMode('cells')}
            style={{ ...BUTTON, ...disabledBtn, background: mode === 'cells' ? COLORS.active : '#fff' }}
          >
            Cells (block / open)
          </button>
          <button
            type="button"
            disabled={readOnly}
            onClick={() => setMode('clues')}
            style={{ ...BUTTON, ...disabledBtn, background: mode === 'clues' ? COLORS.active : '#fff' }}
          >
            Clues &amp; paths
          </button>
        </div>
        <p style={{ margin: 0, fontSize: 13, color: '#555' }}>
          {mode === 'cells'
            ? 'Click a cell to toggle block / open.'
            : selected
              ? 'Click cells in order to build the answer path (first one next to the clue cell). Click the last cell again to remove it. Drag a clue to move it. Click an empty open cell to add another clue, or "+ clue" under this clue to put a second clue in the same cell.'
              : 'Click an empty open cell to add a clue, or a clue cell (or one half of it) to edit it.'}
        </p>
        <div
          style={{ position: 'relative', width: 'min(100%, 560px)', containerType: 'inline-size', userSelect: 'none' }}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
              direction: 'rtl',
              borderTop: BORDER,
              borderRight: BORDER,
            }}
          >
            {/* eslint-disable-next-line react-hooks/refs -- refs are only touched in click/drop handlers (emit, focusClueInput), never while rendering */}
            {renderGrid()}
          </div>
        </div>
        <p style={{ margin: 0, fontSize: 12, color: '#555' }}>
          Drawn right-to-left like the solver: column 0 is the right edge.
        </p>
      </div>

      <div style={{ flex: '1 1 300px', maxWidth: 520, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <label>
            id{' '}
            <input
              value={draft.id}
              disabled={readOnly}
              onChange={(e) => emit({ ...draft, id: e.target.value.trim() })}
              style={{ ...INPUT, width: 110 }}
            />
          </label>
          <label>
            title{' '}
            <input
              value={draft.title}
              dir="rtl"
              disabled={readOnly}
              onChange={(e) => emit({ ...draft, title: e.target.value.replace(/[\r\n]/g, ' ') })}
              style={{ ...INPUT, width: 150 }}
            />
          </label>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <SizeInput label="rows" value={rows} disabled={readOnly} onCommit={(n) => resize(n, cols)} />
          <SizeInput label="cols" value={cols} disabled={readOnly} onCommit={(n) => resize(rows, n)} />
        </div>

        {selected && mode === 'clues' && (
          <fieldset
            disabled={readOnly}
            style={{ border: BORDER, borderRadius: 6, display: 'flex', flexDirection: 'column', gap: 8 }}
          >
            <legend>
              Clue p{sel + 1}
              {sharedCell.length > 1 && ` · ${sharedCell.indexOf(sel) + 1} of ${sharedCell.length} in cell`} · (
              {selected.clueCellPos.r},{selected.clueCellPos.c})
            </legend>
            <input
              ref={clueInput}
              value={selected.snapshot.clue}
              dir="rtl"
              lang="he"
              placeholder="clue"
              onChange={(e) => editSnapshot(sel, 'clue', e.target.value)}
              onBlur={() => commit(sel)}
              onKeyDown={(e) => e.key === 'Enter' && commit(sel)}
              style={INPUT}
            />
            <input
              value={selected.snapshot.answer}
              dir="rtl"
              lang="he"
              placeholder="answer"
              onChange={(e) => editSnapshot(sel, 'answer', e.target.value)}
              onBlur={() => commit(sel)}
              onKeyDown={(e) => e.key === 'Enter' && commit(sel)}
              style={INPUT}
            />
            <span style={{ fontSize: 13, color: letterCount === selected.path.length ? '#2a7a2a' : '#b00020' }}>
              {letterCount} letters / {selected.path.length} path cells
            </span>
            {bank && onCommitClue && (
              <>
                <span
                  role="status"
                  style={{ fontSize: 13, color: selected.clueId != null ? '#2a7a2a' : COLORS.needsPath }}
                >
                  {committing && selected.clueId == null
                    ? 'Saving to bank…'
                    : selected.clueId != null
                      ? 'from bank'
                      : 'not saved to bank'}
                </span>
                {commitError && (
                  <span role="alert" style={{ fontSize: 13, color: '#b00020' }}>
                    {commitError}
                  </span>
                )}
                <details>
                  <summary style={{ cursor: 'pointer', fontSize: 13 }}>Pick from my clues</summary>
                  <input
                    type="search"
                    aria-label="Search my clues"
                    placeholder="search"
                    dir="rtl"
                    value={pickQuery}
                    onChange={(e) => setPickQuery(e.target.value)}
                    style={{ ...INPUT, width: '100%', margin: '6px 0' }}
                  />
                  {selected.path.length === 0 ? (
                    <span style={{ fontSize: 12, color: '#555' }}>
                      Draw the answer path first: clues are offered by length.
                    </span>
                  ) : (
                    (() => {
                      const offered = filterClues(
                        bank.filter((c) => !c.archived_at && [...c.answer].length === selected.path.length),
                        pickQuery
                      )
                      return offered.length === 0 ? (
                        <span style={{ fontSize: 12, color: '#555' }}>
                          No clues with {selected.path.length} letters.
                        </span>
                      ) : (
                        <ul
                          style={{
                            listStyle: 'none',
                            margin: 0,
                            padding: 0,
                            maxHeight: 160,
                            overflowY: 'auto',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 4,
                          }}
                        >
                          {offered.map((c) => (
                            <li key={c.id}>
                              <button
                                type="button"
                                onClick={() => pick(sel, c)}
                                dir="rtl"
                                style={{ ...BUTTON, width: '100%', textAlign: 'start' }}
                              >
                                {c.clue} · {c.answer}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )
                    })()
                  )}
                </details>
              </>
            )}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" onClick={() => patch(sel, (p) => ({ ...p, path: [] }))} style={BUTTON}>
                Clear path
              </button>
              <button type="button" onClick={removeSelected} style={BUTTON}>
                Delete clue
              </button>
              {sharedCell.length < MAX_CLUES_PER_CELL && (
                <button type="button" onClick={() => addSecondClue(selected.clueCellPos)} style={BUTTON}>
                  Add second clue here
                </button>
              )}
              <button type="button" onClick={() => setSel(null)} style={BUTTON}>
                Done
              </button>
            </div>
            {sharedCell.length >= MAX_CLUES_PER_CELL && (
              <span style={{ fontSize: 12, color: '#555' }}>
                This cell holds two clues (the maximum). Click a half of the cell to switch between them.
              </span>
            )}
          </fieldset>
        )}

        <div>
          <strong>{errors.length ? `${errors.length} error${errors.length > 1 ? 's' : ''}` : 'No errors'}</strong>
          <ul style={{ margin: '4px 0 0', paddingInlineStart: 18, fontSize: 13, color: '#b00020' }}>
            {errors.map((e, i) => (
              <li key={i}>
                [{e.rule}]{e.placementId ? ` ${e.placementId}:` : ''} {e.message}
              </li>
            ))}
          </ul>
          {warnings.length > 0 && (
            <ul style={{ margin: '4px 0 0', paddingInlineStart: 18, fontSize: 13, color: COLORS.placeholder }}>
              {warnings.map((w, i) => (
                <li key={i}>
                  [{w.rule}]{w.placementId ? ` ${w.placementId}:` : ''} {w.message}
                </li>
              ))}
            </ul>
          )}
        </div>

        {children}
      </div>
    </div>
  )
}
