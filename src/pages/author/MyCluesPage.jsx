// Route /author/clues: the signed-in author's clue bank. Add a clue, fix the wording of one,
// or archive it. The answer is read-only after creation (a different answer is a new clue).

import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { LoadError, Loading } from '../Message'
import { useAuthorCopy } from './authorCopy'
import { archiveClue, findOrCreateClue, listClues, updateClueText } from '../../clueBank'
import { checkAnswer, checkClue, filterClues, MAX_ANSWER_LENGTH, MAX_CLUE_LENGTH } from '../../clueBankRules'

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

function AddForm({ onAdded }) {
  const [clue, setClue] = useState('')
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function add(e) {
    e.preventDefault()
    const problem = checkClue(clue).error || checkAnswer(answer).error
    if (problem) {
      setError(problem)
      return
    }
    setBusy(true)
    setError('')
    const { data, error: err } = await findOrCreateClue({ clue, answer })
    setBusy(false)
    if (err) {
      setError(err.message)
      return
    }
    onAdded(data)
    setClue('')
    setAnswer('')
  }

  return (
    <form onSubmit={add} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', margin: '12px 0' }}>
      <input
        value={clue}
        disabled={busy}
        placeholder="Clue"
        dir="auto"
        aria-label="Clue"
        maxLength={MAX_CLUE_LENGTH + 20}
        onChange={(e) => setClue(e.target.value)}
        style={{ ...INPUT, flex: '2 1 200px' }}
      />
      <input
        value={answer}
        disabled={busy}
        placeholder="Answer"
        dir="rtl"
        aria-label="Answer"
        maxLength={MAX_ANSWER_LENGTH + 10}
        onChange={(e) => setAnswer(e.target.value)}
        style={{ ...INPUT, flex: '1 1 120px' }}
      />
      <button type="submit" disabled={busy} style={BUTTON}>
        Add
      </button>
      {error && (
        <span role="alert" style={{ flexBasis: '100%' }}>
          {error}
        </span>
      )}
    </form>
  )
}

function ClueRow({ row, onChanged, onArchived }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(row.clue)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function save() {
    if (text.trim() === row.clue) {
      setEditing(false)
      return
    }
    setBusy(true)
    setError('')
    const { data, error: err } = await updateClueText(row.id, text)
    setBusy(false)
    if (err) {
      setError(err.message)
      return
    }
    onChanged(data)
    setEditing(false)
  }

  async function archive() {
    setBusy(true)
    setError('')
    // RLS turns a refused update into zero rows rather than an error.
    const { data, error: err } = await archiveClue(row.id)
    if (err) setError(err.message)
    else if (!data?.length) setError('Could not archive this clue.')
    else {
      onArchived(row.id)
      return
    }
    setBusy(false)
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
      {editing ? (
        <input
          value={text}
          disabled={busy}
          dir="auto"
          aria-label="Edit clue"
          // eslint-disable-next-line jsx-a11y/no-autofocus -- inline edit input opens on a user click; focus is the expected result
          autoFocus
          onChange={(e) => setText(e.target.value)}
          style={{ ...INPUT, flex: '2 1 200px' }}
        />
      ) : (
        <span dir="auto" style={{ flex: '2 1 200px' }}>
          {row.clue}
        </span>
      )}
      <span dir="rtl" style={{ flex: '1 1 100px', fontWeight: 600 }}>
        {row.answer}
      </span>
      <span style={{ fontSize: 13 }}>{row.length} letters</span>
      {editing ? (
        <span>
          <button onClick={save} disabled={busy} style={BUTTON}>
            Save
          </button>{' '}
          <button
            onClick={() => {
              setEditing(false)
              setText(row.clue)
              setError('')
            }}
            disabled={busy}
            style={BUTTON}
          >
            Cancel
          </button>
        </span>
      ) : confirming ? (
        <span>
          Archive this clue?{' '}
          <button onClick={archive} disabled={busy} style={BUTTON}>
            Archive
          </button>{' '}
          <button onClick={() => setConfirming(false)} disabled={busy} style={BUTTON}>
            Cancel
          </button>
        </span>
      ) : (
        <span>
          <button onClick={() => setEditing(true)} style={BUTTON}>
            Edit
          </button>{' '}
          <button onClick={() => setConfirming(true)} style={BUTTON}>
            Archive
          </button>
        </span>
      )}
      {error && (
        <span role="alert" style={{ flexBasis: '100%' }}>
          {error}
        </span>
      )}
    </li>
  )
}

export default function MyCluesPage() {
  const a = useAuthorCopy()
  const [clues, setClues] = useState(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')

  useEffect(() => {
    listClues().then(({ data, error: e }) => (e ? setError(e.message) : setClues(data)))
  }, [])

  const shown = useMemo(() => (clues ? filterClues(clues, query) : []), [clues, query])

  if (error) return <LoadError title={a.clues.loadError} detail={error} toBoards />
  if (!clues) return <Loading />

  // A re-added pair is already listed (find-or-create returns the same row): replace, never duplicate.
  const added = (row) => setClues((cs) => [row, ...cs.filter((c) => c.id !== row.id)])

  return (
    <div style={{ padding: 16 }}>
      <p>
        <Link to="/author">← My boards</Link>
      </p>
      <h1>My clues</h1>
      <AddForm onAdded={added} />
      <input
        type="search"
        value={query}
        placeholder="Search clues and answers"
        dir="auto"
        aria-label="Search"
        onChange={(e) => setQuery(e.target.value)}
        style={{ ...INPUT, width: '100%', maxWidth: 360 }}
      />
      {clues.length === 0 ? (
        <p>No clues yet. Add your first one above.</p>
      ) : shown.length === 0 ? (
        <p>No clues match.</p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0 }}>
          {shown.map((r) => (
            <ClueRow
              key={r.id}
              row={r}
              onChanged={(next) => setClues((cs) => cs.map((c) => (c.id === next.id ? next : c)))}
              onArchived={(id) => setClues((cs) => cs.filter((c) => c.id !== id))}
            />
          ))}
        </ul>
      )}
    </div>
  )
}
