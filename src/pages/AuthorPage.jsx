// Dev-only local board editor (route /author/local, only registered under `vite dev`).
// Nothing is saved server-side: the draft lives in localStorage and the output
// is the same paste-into-Supabase SQL script as supabase/boards/add_board_2_4x4.sql. This is the
// thin wrapper around <BoardEditor> (src/pages/author/BoardEditor.jsx): it owns the
// draft, the autosave, JSON import/export and Copy SQL. See src/boardSql.js for the
// export and src/validateBoard.js for the live checks.

import { useEffect, useMemo, useRef, useState } from 'react'
import { validateBoard } from '../validateBoard'
import { boardToSql, toBoardRow } from '../boardSql'
import BoardEditor from './author/BoardEditor'
import { blankCells } from './author/boardCells'

const STORAGE_KEY = 'author:draft'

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

const newDraft = () => ({
  id: 'board-new',
  title: 'לוח חדש',
  rows: 4,
  cols: 4,
  cells: blankCells(4, 4),
  placements: [],
})

// Accepts a stored draft or an exported board row (JSON from validate-board.mjs
// works too); returns null when it isn't board-shaped.
function normalizeDraft(d) {
  if (
    !d ||
    !Number.isInteger(d.rows) ||
    !Number.isInteger(d.cols) ||
    !Array.isArray(d.cells) ||
    !Array.isArray(d.placements)
  )
    return null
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

export default function AuthorPage() {
  const [draft, setDraft] = useState(loadDraft)
  const [message, setMessage] = useState('')
  const fileRef = useRef(null)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(draft))
    } catch {
      // storage blocked: the draft just isn't remembered
    }
  }, [draft])

  const board = useMemo(() => toBoardRow(draft), [draft])
  const { errors } = useMemo(() => validateBoard(board), [board])
  const sql = useMemo(() => boardToSql(draft), [draft])

  function startNew() {
    if (!window.confirm('Discard the current draft and start a new board?')) return
    setDraft(newDraft())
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

  return (
    <BoardEditor value={draft} onChange={setDraft}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={copySql}
          disabled={errors.length > 0}
          style={{ ...BUTTON, opacity: errors.length ? 0.5 : 1, cursor: errors.length ? 'not-allowed' : 'pointer' }}
        >
          Copy SQL
        </button>
        <button type="button" onClick={exportJson} style={BUTTON}>
          Export JSON
        </button>
        <button type="button" onClick={() => fileRef.current?.click()} style={BUTTON}>
          Import JSON
        </button>
        <button type="button" onClick={startNew} style={BUTTON}>
          New board
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => {
            importJson(e.target.files[0])
            e.target.value = ''
          }}
        />
      </div>
      {message && (
        <p role="status" style={{ margin: 0, fontSize: 13 }}>
          {message}
        </p>
      )}
      <textarea
        readOnly
        value={sql}
        dir="ltr"
        rows={14}
        style={{ ...INPUT, fontFamily: 'monospace', fontSize: 12, width: '100%' }}
      />
    </BoardEditor>
  )
}
