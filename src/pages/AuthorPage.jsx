// @ts-check
// Dev-only editor (/author/local, `vite dev` only): the draft stays in localStorage, and the output is a
// paste-into-Supabase SQL script (src/boardSql.js) like supabase/boards/add_board_2_4x4.sql.

import { useEffect, useMemo, useRef, useState } from 'react'
import { validateBoard } from '../validateBoard'
import { boardToSql, toBoardRow } from '../boardSql'
import BoardEditor from './author/BoardEditor'
import { blankCells } from './author/boardCells'
import { downloadText } from './author/downloadText'
import { BTN, BTN_GHOST } from './author/ui'

/** @import { Draft } from '../types.js' */

// Only the props this page passes: BoardEditor is not typed yet, so all its other props read as required.
const Editor =
  /** @type {import('react').ComponentType<{ value: Draft, onChange: (next: Draft) => void, children: import('react').ReactNode }>} */ (
    BoardEditor
  )

const STORAGE_KEY = 'author:draft'

/** @returns {Draft} */
const newDraft = () => ({
  id: 'board-new',
  title: 'לוח חדש',
  description: '',
  rows: 4,
  cols: 4,
  cells: blankCells(4, 4),
  placements: [],
})

// Accepts a stored draft or an exported board row (JSON from validate-board.mjs
// works too); returns null when it isn't board-shaped.
/**
 * @param {Draft | null | undefined} d parsed JSON, so only what is checked below can be relied on
 * @returns {Draft | null}
 */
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
    description: String(d.description ?? ''),
    rows: d.rows,
    cols: d.cols,
    cells: d.cells,
    placements: d.placements.map((p) => ({
      clueCellPos: p.clueCellPos,
      path: Array.isArray(p.path) ? p.path : [],
      ...(p.pictureAt && { pictureAt: p.pictureAt }),
      snapshot: {
        clue: String(p.snapshot?.clue ?? ''),
        answer: String(p.snapshot?.answer ?? ''),
        ...(typeof p.snapshot?.image === 'string' && { image: p.snapshot.image }),
      },
    })),
  }
}

function loadDraft() {
  try {
    return normalizeDraft(JSON.parse(/** @type {string} */ (localStorage.getItem(STORAGE_KEY)))) ?? newDraft()
  } catch {
    return newDraft()
  }
}

export default function AuthorPage() {
  const [draft, setDraft] = useState(loadDraft)
  const [message, setMessage] = useState('')
  const fileRef = useRef(/** @type {HTMLInputElement | null} */ (null))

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
    downloadText(`${draft.id || 'board'}.json`, JSON.stringify(board, null, 2), 'application/json')
  }

  /** @param {File | undefined} file */
  async function importJson(file) {
    if (!file) return
    try {
      const next = normalizeDraft(JSON.parse(await file.text()))
      if (!next) throw new Error('not a board (needs rows, cols, cells, placements)')
      setDraft(next)
      setMessage(`Imported ${file.name}`)
    } catch (e) {
      setMessage(`Import failed: ${/** @type {Error} */ (e).message}`)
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

  // The shared editor follows the page language; this dev-only page's own controls stay English.
  return (
    <Editor value={draft} onChange={setDraft}>
      <div className="au-bar" lang="en" dir="ltr">
        <button type="button" onClick={copySql} disabled={errors.length > 0} className={BTN}>
          Copy SQL
        </button>
        <button type="button" onClick={exportJson} className={BTN_GHOST}>
          Export JSON
        </button>
        <button type="button" onClick={() => fileRef.current?.click()} className={BTN_GHOST}>
          Import JSON
        </button>
        <button type="button" onClick={startNew} className={BTN_GHOST}>
          New board
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => {
            importJson(/** @type {FileList} */ (e.target.files)[0])
            e.target.value = ''
          }}
        />
      </div>
      {message && (
        <p role="status" lang="en" dir="ltr">
          {message}
        </p>
      )}
      <label className="au-field" lang="en" dir="ltr">
        SQL script
        <textarea readOnly value={sql} dir="ltr" rows={14} className="au-input au-sql" />
      </label>
    </Editor>
  )
}
