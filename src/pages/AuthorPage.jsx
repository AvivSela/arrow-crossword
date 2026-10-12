// Dev-only board editor (route /author, only registered under `vite dev`).
// Nothing is saved server-side: the draft lives in localStorage and the output
// is the same paste-into-Supabase SQL script as add_board_2_4x4.sql. See
// src/boardSql.js for the export and src/validateBoard.js for the live checks.

import { useEffect, useMemo, useRef, useState } from 'react'
import { Arrow } from '../Arrow'
import { analyzeBoard, cellKey, getCellInfo, isAdjacent, layoutClues, MAX_CLUES_PER_CELL } from '../boardRender'
import { validateBoard } from '../validateBoard'
import { boardToSql, toBoardRow } from '../boardSql'

const STORAGE_KEY = 'author:draft'
const MAX_SIZE = 15

const BORDER = '1px solid #1a1a1a'
const COLORS = { path: '#FFF3B0', active: '#FFD54F', clue: '#E4EDF2', clueActive: '#C3D9E6', pending: '#F6D6A8' }
const BUTTON = { fontSize: 14, padding: '4px 10px', borderRadius: 6, border: '1px solid #1a1a1a', cursor: 'pointer', color: '#1a1a1a', background: '#fff' }
const INPUT = { fontSize: 16, padding: '4px 8px', borderRadius: 6, border: '1px solid #1a1a1a', boxSizing: 'border-box' }

const blankCells = (rows, cols, old = []) =>
  Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => old[r]?.[c] ?? { role: 'open' }))

const newDraft = () => ({ id: 'board-new', title: 'לוח חדש', rows: 4, cols: 4, cells: blankCells(4, 4), placements: [] })

// Accepts a stored draft or an exported board row (JSON from validate-board.mjs
// works too); returns null when it isn't board-shaped.
function normalizeDraft(d) {
  if (!d || !Number.isInteger(d.rows) || !Number.isInteger(d.cols) || !Array.isArray(d.cells) || !Array.isArray(d.placements)) return null
  return {
    id: String(d.id ?? 'board-new'),
    title: String(d.title ?? ''),
    rows: d.rows,
    cols: d.cols,
    cells: d.cells,
    placements: d.placements.map((p) => ({
      clueCellPos: p.clueCellPos,
      path: Array.isArray(p.path) ? p.path : [],
      snapshot: { clue: String(p.snapshot?.clue ?? ''), answer: String(p.snapshot?.answer ?? '') },
    })),
  }
}

function loadDraft() {
  try {
    return normalizeDraft(JSON.parse(localStorage.getItem(STORAGE_KEY))) ?? newDraft()
  } catch {
    return newDraft()
  }
}

// Applies on blur/Enter rather than per keystroke: clearing the field to retype
// a size would otherwise pass through 0 -> 1 and drop every placement outside it.
function SizeInput({ label, value, onCommit }) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  const commit = () => {
    const n = Number(text)
    if (Number.isInteger(n) && n >= 1 && n !== value) onCommit(n)
    else setText(String(value))
  }
  return (
    <label>
      {label}{' '}
      <input
        type="number" min={1} max={MAX_SIZE} value={text} style={{ ...INPUT, width: 64 }}
        onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()}
      />
    </label>
  )
}

const samePos = (a, b) => a.r === b.r && a.c === b.c

export default function AuthorPage() {
  const [draft, setDraft] = useState(loadDraft)
  const [mode, setMode] = useState('clues')
  const [sel, setSel] = useState(null) // index into draft.placements
  const [message, setMessage] = useState('')
  const fileRef = useRef(null)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(draft))
    } catch {
      // storage blocked: the draft just isn't remembered
    }
  }, [draft])

  const { rows, cols } = draft
  const board = useMemo(() => toBoardRow(draft), [draft])
  const { errors } = useMemo(() => validateBoard(board), [board])
  const sql = useMemo(() => boardToSql(draft), [draft])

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

  const pending = useMemo(() => {
    const m = new Map()
    board.placements.forEach((p, i) => {
      if (p.path.length === 0) m.set(cellKey(p.clueCellPos.r, p.clueCellPos.c), i)
    })
    return m
  }, [board])
  const pathKeys = useMemo(() => new Set(board.placements.flatMap((p) => p.path.map((q) => cellKey(q.r, q.c)))), [board])
  const selected = sel != null ? draft.placements[sel] : null
  const selPathOrder = useMemo(() => new Map((selected?.path ?? []).map((q, i) => [cellKey(q.r, q.c), i + 1])), [selected])

  const idToIndex = (id) => Number(id.slice(1)) - 1
  const cluesAt = (r, c) => draft.placements.flatMap((p, i) => (samePos(p.clueCellPos, { r, c }) ? [i] : []))
  const patch = (i, fn) => setDraft((d) => ({ ...d, placements: d.placements.map((p, j) => (j === i ? fn(p) : p)) }))

  function clickCell(r, c) {
    if (mode === 'cells') {
      setDraft((d) => ({
        ...d,
        cells: d.cells.map((row, rr) => row.map((cell, cc) => (rr === r && cc === c ? { role: cell.role === 'block' ? 'open' : 'block' } : cell))),
      }))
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
      setDraft((d) => ({ ...d, placements: [...d.placements, { clueCellPos: { r, c }, path: [], snapshot: { clue: '', answer: '' } }] }))
      setSel(draft.placements.length)
    }
  }

  function resize(nextRows, nextCols) {
    const rr = Math.min(MAX_SIZE, Math.max(1, nextRows || 1))
    const cc = Math.min(MAX_SIZE, Math.max(1, nextCols || 1))
    const inside = (p) => p.r < rr && p.c < cc
    setDraft((d) => ({
      ...d,
      rows: rr,
      cols: cc,
      cells: blankCells(rr, cc, d.cells),
      placements: d.placements.filter((p) => inside(p.clueCellPos) && p.path.every(inside)),
    }))
    setSel(null)
  }

  function removeSelected() {
    setDraft((d) => ({ ...d, placements: d.placements.filter((_, i) => i !== sel) }))
    setSel(null)
  }

  function startNew() {
    if (!window.confirm('Discard the current draft and start a new board?')) return
    setDraft(newDraft())
    setSel(null)
    setMessage('')
  }

  function exportJson() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(board, null, 2)], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${draft.id || 'board'}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  async function importJson(file) {
    if (!file) return
    try {
      const next = normalizeDraft(JSON.parse(await file.text()))
      if (!next) throw new Error('not a board (needs rows, cols, cells, placements)')
      setDraft(next)
      setSel(null)
      setMessage(`Imported ${file.name}`)
    } catch (e) {
      setMessage(`Import failed: ${e.message}`)
    }
  }

  async function copySql() {
    try {
      await navigator.clipboard.writeText(sql)
      setMessage('SQL copied')
    } catch {
      setMessage('Copy blocked by the browser: select the text below and copy it')
    }
  }

  const cellSize = `calc(100cqw / ${cols})`
  const letterCount = selected ? [...selected.snapshot.answer.replace(/\s/g, '')].length : 0

  const renderGrid = () =>
    Array.from({ length: rows }).map((_, r) =>
      Array.from({ length: cols }).map((_, c) => {
        const key = `${r}-${c}`
        const k = cellKey(r, c)
        const base = { aspectRatio: '1', minWidth: 0, boxSizing: 'border-box', borderLeft: BORDER, borderBottom: BORDER, cursor: 'pointer', position: 'relative' }
        const onClick = () => clickCell(r, c)

        if (draft.cells[r][c].role === 'block') return <div key={key} onClick={onClick} style={{ ...base, background: '#111' }} />

        if (pending.has(k)) {
          const i = pending.get(k)
          return (
            <div key={key} onClick={onClick} style={{ ...base, background: i === sel ? COLORS.clueActive : COLORS.pending, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: `max(7px, calc(${cellSize} * 0.22))`, direction: 'rtl', textAlign: 'center', overflow: 'hidden' }}>
              {draft.placements[i].snapshot.clue}
            </div>
          )
        }

        const info = analysis ? getCellInfo(renderBoard, analysis, r, c, { rtl: true }) : { type: 'empty' }

        if (info.type === 'clue') {
          const { orientation, clues } = layoutClues(info.clues)
          const split = orientation !== 'single'
          const side = orientation === 'side'
          return (
            <div key={key} onClick={onClick} style={{ ...base, background: COLORS.clue, display: 'flex', flexDirection: side ? 'row' : 'column', direction: 'ltr' }}>
              {clues.map((clue, i) => (
                <div
                  key={clue.placement.id}
                  style={{
                    flex: 1, minWidth: 0, minHeight: 0, boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', direction: 'rtl',
                    background: idToIndex(clue.placement.id) === sel ? COLORS.clueActive : undefined,
                    fontSize: `max(7px, calc(${cellSize} * ${split ? 0.17 : 0.22}))`, lineHeight: split ? 1 : undefined, textAlign: 'center', overflow: 'hidden', padding: split ? 1 : 3,
                    [side ? 'borderLeft' : 'borderTop']: i > 0 ? BORDER : undefined,
                  }}
                >
                  {clue.placement.snapshot.clue}
                </div>
              ))}
              {clues.map((clue, i) => (
                <Arrow key={clue.placement.id} entry={clue.arrowDirection} turn={clue.turnDirection} slot={i} orientation={orientation} />
              ))}
            </div>
          )
        }

        if (info.type === 'answer') {
          const { placement, index } = info.entries[0]
          const letter = [...placement.snapshot.answer][index] ?? ''
          return (
            <div key={key} onClick={onClick} style={{ ...base, background: selPathOrder.has(k) ? COLORS.path : '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: `calc(${cellSize} * 0.5)` }}>
              {letter}
              {selPathOrder.has(k) && <span style={{ position: 'absolute', left: '6%', top: '2%', fontSize: '0.3em', color: '#7a7a7a' }}>{selPathOrder.get(k)}</span>}
            </div>
          )
        }

        return <div key={key} onClick={onClick} style={{ ...base, background: selPathOrder.has(k) ? COLORS.path : '#fff' }} />
      })
    )

  return (
    <div style={{ padding: 16, display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start', color: '#1a1a1a' }}>
      <div style={{ flex: '1 1 320px', maxWidth: 560, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => setMode('cells')} style={{ ...BUTTON, background: mode === 'cells' ? COLORS.active : '#fff' }}>Cells (block / open)</button>
          <button type="button" onClick={() => setMode('clues')} style={{ ...BUTTON, background: mode === 'clues' ? COLORS.active : '#fff' }}>Clues &amp; paths</button>
        </div>
        <p style={{ margin: 0, fontSize: 13, color: '#555' }}>
          {mode === 'cells'
            ? 'Click a cell to toggle block / open.'
            : selected
              ? 'Click cells in order to build the answer path (first one next to the clue cell). Click the last cell again to remove it. Click an empty open cell to add another clue.'
              : 'Click an empty open cell to add a clue, or a clue cell to edit it.'}
        </p>
        <div style={{ position: 'relative', width: 'min(100%, 560px)', containerType: 'inline-size', userSelect: 'none' }}>
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, direction: 'rtl', borderTop: BORDER, borderRight: BORDER }}>
            {renderGrid()}
          </div>
        </div>
        <p style={{ margin: 0, fontSize: 12, color: '#555' }}>Drawn right-to-left like the solver: column 0 is the right edge.</p>
      </div>

      <div style={{ flex: '1 1 300px', maxWidth: 520, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <label>id <input value={draft.id} onChange={(e) => setDraft({ ...draft, id: e.target.value.trim() })} style={{ ...INPUT, width: 110 }} /></label>
          <label>title <input value={draft.title} dir="rtl" onChange={(e) => setDraft({ ...draft, title: e.target.value.replace(/[\r\n]/g, ' ') })} style={{ ...INPUT, width: 150 }} /></label>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <SizeInput label="rows" value={rows} onCommit={(n) => resize(n, cols)} />
          <SizeInput label="cols" value={cols} onCommit={(n) => resize(rows, n)} />
        </div>

        {selected && mode === 'clues' && (
          <fieldset style={{ border: BORDER, borderRadius: 6, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <legend>Clue p{sel + 1} at ({selected.clueCellPos.r},{selected.clueCellPos.c})</legend>
            <input
              value={selected.snapshot.clue}
              dir="rtl"
              lang="he"
              placeholder="clue"
              onChange={(e) => patch(sel, (p) => ({ ...p, snapshot: { ...p.snapshot, clue: e.target.value } }))}
              style={INPUT}
            />
            <input
              value={selected.snapshot.answer}
              dir="rtl"
              lang="he"
              placeholder="answer"
              onChange={(e) => patch(sel, (p) => ({ ...p, snapshot: { ...p.snapshot, answer: e.target.value } }))}
              style={INPUT}
            />
            <span style={{ fontSize: 13, color: letterCount === selected.path.length ? '#2a7a2a' : '#b00020' }}>
              {letterCount} letters / {selected.path.length} path cells
            </span>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" onClick={() => patch(sel, (p) => ({ ...p, path: [] }))} style={BUTTON}>Clear path</button>
              <button type="button" onClick={removeSelected} style={BUTTON}>Delete clue</button>
              <button type="button" onClick={() => setSel(null)} style={BUTTON}>Done</button>
            </div>
            {cluesAt(selected.clueCellPos.r, selected.clueCellPos.c).length >= MAX_CLUES_PER_CELL && (
              <span style={{ fontSize: 12, color: '#555' }}>This cell holds two clues (the maximum). Click it again to switch between them.</span>
            )}
          </fieldset>
        )}

        <div>
          <strong>{errors.length ? `${errors.length} error${errors.length > 1 ? 's' : ''}` : 'No errors'}</strong>
          <ul style={{ margin: '4px 0 0', paddingInlineStart: 18, fontSize: 13, color: '#b00020' }}>
            {errors.map((e, i) => (
              <li key={i}>[{e.rule}]{e.placementId ? ` ${e.placementId}:` : ''} {e.message}</li>
            ))}
          </ul>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" onClick={copySql} disabled={errors.length > 0} style={{ ...BUTTON, opacity: errors.length ? 0.5 : 1, cursor: errors.length ? 'not-allowed' : 'pointer' }}>Copy SQL</button>
          <button type="button" onClick={exportJson} style={BUTTON}>Export JSON</button>
          <button type="button" onClick={() => fileRef.current?.click()} style={BUTTON}>Import JSON</button>
          <button type="button" onClick={startNew} style={BUTTON}>New board</button>
          <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { importJson(e.target.files[0]); e.target.value = '' }} />
        </div>
        {message && <p role="status" style={{ margin: 0, fontSize: 13 }}>{message}</p>}
        <textarea readOnly value={sql} dir="ltr" rows={14} style={{ ...INPUT, fontFamily: 'monospace', fontSize: 12, width: '100%' }} />
      </div>
    </div>
  )
}
