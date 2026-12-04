// Route /author/clues: the signed-in author's clue bank. Add a clue, fix the wording of one,
// or archive it. The answer is read-only after creation (a different answer is a new clue).

import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { LoadError, Loading } from '../Message'
import { archiveClue, findOrCreateClue, listClues, updateClueText } from '../../clueBank'
import { checkAnswer, checkClue, filterClues, MAX_ANSWER_LENGTH, MAX_CLUE_LENGTH } from '../../clueBankRules'
import { useAuthorCopy } from './authorCopy'
import { toMessage } from './messages'
import Msg from './Msg'
import { useReturnFocus } from './useReturnFocus'
import { BTN, BTN_GHOST } from './ui'

function AddForm({ onAdded }) {
  const a = useAuthorCopy()
  const [clue, setClue] = useState('')
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function add(e) {
    e.preventDefault()
    const failed = [checkClue(clue), checkAnswer(answer)].find((check) => check.error)
    if (failed) {
      setError({ key: failed.reason })
      return
    }
    setBusy(true)
    setError(null)
    const { data, error: err } = await findOrCreateClue({ clue, answer })
    setBusy(false)
    if (err) {
      setError(toMessage(err))
      return
    }
    onAdded(data)
    setClue('')
    setAnswer('')
  }

  return (
    <form onSubmit={add} className="lp-card au-form">
      <label className="au-field au-field--grow">
        {a.clues.clue}
        <input
          value={clue}
          disabled={busy}
          dir="auto"
          maxLength={MAX_CLUE_LENGTH + 20}
          onChange={(e) => setClue(e.target.value)}
          className="au-input"
        />
      </label>
      <label className="au-field au-field--grow">
        {a.clues.answer}
        <input
          value={answer}
          disabled={busy}
          dir="rtl"
          lang="he"
          maxLength={MAX_ANSWER_LENGTH * 2}
          onChange={(e) => setAnswer(e.target.value)}
          className="au-input"
        />
      </label>
      <button type="submit" disabled={busy} className={BTN}>
        {a.clues.add}
      </button>
      {error && (
        <p role="alert" className="au-error">
          <Msg m={error} />
        </p>
      )}
    </form>
  )
}

function ClueRow({ row, onChanged, onArchived }) {
  const a = useAuthorCopy()
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(row.clue)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const editButton = useReturnFocus(editing)
  const archiveButton = useReturnFocus(confirming)

  async function save() {
    if (text.trim() === row.clue) {
      setEditing(false)
      return
    }
    setBusy(true)
    setError(null)
    const { data, error: err } = await updateClueText(row.id, text)
    setBusy(false)
    if (err) {
      setError(toMessage(err))
      return
    }
    onChanged(data)
    setEditing(false)
  }

  async function archive() {
    setBusy(true)
    setError(null)
    // RLS turns a refused update into zero rows rather than an error.
    const { data, error: err } = await archiveClue(row.id)
    if (err) setError(toMessage(err))
    else if (!data?.length) setError({ key: 'archiveFailed' })
    else {
      onArchived(row.id)
      return
    }
    setBusy(false)
  }

  function cancelEdit() {
    setEditing(false)
    setText(row.clue)
    setError(null)
  }

  let actions
  if (editing) {
    actions = (
      <span className="au-bar">
        <button type="button" onClick={save} disabled={busy} className={BTN}>
          {a.clues.save}
        </button>
        <button type="button" onClick={cancelEdit} disabled={busy} className={BTN_GHOST}>
          {a.cancel}
        </button>
      </span>
    )
  } else if (confirming) {
    actions = (
      <span className="au-confirm">
        <span>{a.clues.confirmArchive}</span>
        <button type="button" onClick={archive} disabled={busy} className={BTN}>
          {a.clues.archive}
        </button>
        <button
          type="button"
          // eslint-disable-next-line jsx-a11y/no-autofocus -- the confirmation opens on a user click; focus the safe choice
          autoFocus
          onClick={() => setConfirming(false)}
          disabled={busy}
          className={BTN_GHOST}
        >
          {a.cancel}
        </button>
      </span>
    )
  } else {
    actions = (
      <span className="au-bar">
        <button type="button" ref={editButton} onClick={() => setEditing(true)} className={BTN_GHOST}>
          {a.clues.edit}
        </button>
        <button type="button" ref={archiveButton} onClick={() => setConfirming(true)} className={BTN_GHOST}>
          {a.clues.archive}
        </button>
      </span>
    )
  }

  return (
    <li className="lp-card lp-row">
      {editing ? (
        <input
          value={text}
          disabled={busy}
          dir="auto"
          aria-label={a.clues.editLabel}
          // eslint-disable-next-line jsx-a11y/no-autofocus -- inline edit input opens on a user click; focus is the expected result
          autoFocus
          onChange={(e) => setText(e.target.value)}
          className="au-input au-row__edit"
        />
      ) : (
        <span className="au-cluetext">
          <bdi>{row.clue}</bdi>
        </span>
      )}
      <span className="au-answer">
        <bdi lang="he">{row.answer}</bdi>
      </span>
      <span className="au-meta">{a.clues.letters(row.length)}</span>
      {actions}
      {error && (
        <p role="alert" className="au-error">
          <Msg m={error} />
        </p>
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
    <section className="lp-intro lp-section">
      <p className="au-back">
        <Link to="/me/boards">{a.backToBoards}</Link>
      </p>
      <h1 className="lp-title lp-title--block">{a.clues.title}</h1>
      <div className="au-stack">
        <AddForm onAdded={added} />
        <label className="au-field au-search">
          {a.clues.search}
          <input
            type="search"
            value={query}
            placeholder={a.clues.searchHint}
            dir="auto"
            onChange={(e) => setQuery(e.target.value)}
            className="au-input"
          />
        </label>
        {clues.length === 0 ? (
          <p>{a.clues.empty}</p>
        ) : shown.length === 0 ? (
          <p>{a.clues.noMatch}</p>
        ) : (
          <ul className="lp-list">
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
    </section>
  )
}
