// Route /author (index): the signed-in author's boards, newest first, with New and
// Delete (drafts only). RLS also returns public rows, so the query filters by owner.

import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth/useAuth'
import { supabase } from '../../supabaseClient'
import { MAX_SIZE } from '../../boardRender'
import { blankCells } from './boardCells'
import { LoadError, Loading } from '../Message'
import { useAuthorCopy } from './authorCopy'
import { forkBoard } from './boardActions'
import { insertErrorMessage } from '../../supabaseErrors'

const BUTTON = {
  fontSize: 14,
  padding: '4px 10px',
  borderRadius: 6,
  border: '1px solid #1a1a1a',
  cursor: 'pointer',
  color: '#1a1a1a',
  background: '#fff',
}
const BIG_BUTTON = { fontSize: 16, minHeight: 44, padding: '0 20px' }
const INPUT = {
  fontSize: 16,
  padding: '4px 8px',
  borderRadius: 6,
  border: '1px solid #1a1a1a',
  boxSizing: 'border-box',
}

const clampSize = (n) => Math.min(MAX_SIZE, Math.max(1, Math.round(n) || 1))

function relativeTime(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'just now'
  const units = [
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ]
  for (const [name, size] of units) {
    if (s >= size) {
      const n = Math.floor(s / size)
      return `${n} ${name}${n === 1 ? '' : 's'} ago`
    }
  }
}

function NewBoardForm({ onCancel }) {
  const navigate = useNavigate()
  const [title, setTitle] = useState('')
  const [rows, setRows] = useState(5)
  const [cols, setCols] = useState(5)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function create(e) {
    e.preventDefault()
    const t = title.trim()
    if (!t) {
      setError('Enter a title.')
      return
    }
    const r = clampSize(rows)
    const c = clampSize(cols)
    setBusy(true)
    setError('')
    const { data, error: err } = await supabase
      .from('boards')
      .insert({ title: t, rows: r, cols: c, cells: blankCells(r, c), placements: [] })
      .select('id')
      .single()
    if (err) {
      setError(insertErrorMessage(err))
      setBusy(false)
    } else {
      navigate(`/author/${data.id}`)
    }
  }

  const size = (label, value, set) => (
    <label>
      {label}{' '}
      <input
        type="number"
        min={1}
        max={MAX_SIZE}
        value={value}
        disabled={busy}
        style={{ ...INPUT, width: 64 }}
        onChange={(e) => set(e.target.value === '' ? '' : Number(e.target.value))}
      />
    </label>
  )

  return (
    <form
      onSubmit={create}
      style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', margin: '12px 0' }}
    >
      <input
        value={title}
        disabled={busy}
        placeholder="Title"
        maxLength={100}
        dir="auto"
        aria-label="Title"
        onChange={(e) => setTitle(e.target.value)}
        style={{ ...INPUT, flex: '1 1 160px' }}
      />
      {size('Rows', rows, setRows)}
      {size('Cols', cols, setCols)}
      <button type="submit" disabled={busy} style={BUTTON}>
        Create
      </button>
      <button type="button" disabled={busy} onClick={onCancel} style={BUTTON}>
        Cancel
      </button>
      {error && (
        <span role="alert" style={{ flexBasis: '100%' }}>
          {error}
        </span>
      )}
    </form>
  )
}

function Badges({ board }) {
  const text = board.status === 'published' ? `published, ${board.listed ? 'listed' : 'unlisted'}` : board.status
  return <span style={{ fontSize: 12, border: '1px solid #1a1a1a', borderRadius: 10, padding: '1px 8px' }}>{text}</span>
}

function BoardRow({ board, onDeleted }) {
  const navigate = useNavigate()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function remove() {
    setBusy(true)
    setError('')
    // RLS turns a refused delete into zero rows rather than an error, so ask for the row back.
    const { data, error: e } = await supabase.from('boards').delete().eq('id', board.id).select('id')
    if (e) setError(e.message)
    else if (!data?.length) setError('Could not delete this board.')
    else {
      onDeleted(board.id)
      return
    }
    setBusy(false)
  }

  async function fork() {
    setBusy(true)
    setError('')
    const result = await forkBoard(board.id)
    if (result.error) {
      setError(result.error)
      setBusy(false)
    } else navigate(`/author/${result.id}`)
  }

  return (
    <li
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 8,
        alignItems: 'center',
        padding: '8px 0',
        borderBottom: '1px solid #ddd',
      }}
    >
      <Link to={`/author/${board.id}`} dir="auto" style={{ flex: '1 1 160px', fontWeight: 600 }}>
        {board.title || '(untitled)'}
      </Link>
      <span>
        {board.rows}×{board.cols}
      </span>
      <Badges board={board} />
      <span style={{ fontSize: 13 }}>{relativeTime(board.updated_at)}</span>
      {board.status === 'draft' &&
        (confirming ? (
          <span>
            Delete this draft?{' '}
            <button onClick={remove} disabled={busy} style={BUTTON}>
              Delete
            </button>{' '}
            <button onClick={() => setConfirming(false)} disabled={busy} style={BUTTON}>
              Cancel
            </button>
          </span>
        ) : (
          <button onClick={() => setConfirming(true)} style={BUTTON}>
            Delete
          </button>
        ))}
      {board.status === 'published' && (
        <button onClick={fork} disabled={busy} style={BUTTON}>
          Fork
        </button>
      )}
      {error && (
        <span role="alert" style={{ flexBasis: '100%' }}>
          {error}
        </span>
      )}
    </li>
  )
}

export default function MyBoardsPage({ localEditorLink }) {
  const { user, signOut } = useAuth()
  const a = useAuthorCopy()
  const [boards, setBoards] = useState(null)
  const [error, setError] = useState(null)
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    let active = true
    supabase
      .from('boards')
      .select('id, title, status, listed, rows, cols, updated_at')
      .eq('owner_id', user.id)
      .order('updated_at', { ascending: false })
      .then(({ data, error: e }) => {
        if (!active) return
        if (e) setError({ detail: e.message })
        else setBoards(data)
      })
      .catch((e) => active && setError({ detail: e.message }))
    return () => {
      active = false
    }
  }, [user.id])

  if (error) return <LoadError title={a.boards.loadError} detail={error.detail} />
  if (!boards) return <Loading />

  return (
    <div style={{ padding: 16 }}>
      <h1>My boards</h1>
      <p>Signed in as {user.email}</p>
      <p>
        <Link to="/author/clues">My clues</Link>
      </p>
      {creating ? (
        <NewBoardForm onCancel={() => setCreating(false)} />
      ) : (
        <p>
          <button onClick={() => setCreating(true)} style={BIG_BUTTON}>
            New board
          </button>
        </p>
      )}
      {boards.length === 0 ? (
        <p>No boards yet. Create your first one.</p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0 }}>
          {boards.map((b) => (
            <BoardRow key={b.id} board={b} onDeleted={(id) => setBoards((bs) => bs.filter((x) => x.id !== id))} />
          ))}
        </ul>
      )}
      {localEditorLink}
      <button onClick={signOut} style={BIG_BUTTON}>
        Sign out
      </button>
    </div>
  )
}
