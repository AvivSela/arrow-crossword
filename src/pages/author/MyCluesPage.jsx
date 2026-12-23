// The "My clues" section of /me/clues: the signed-in author's clue bank. Add a clue, fix the wording of one,
// or archive it. The answer is read-only after creation (a different answer is a new clue).

import { useEffect, useMemo, useRef, useState } from 'react'
import { imageUrl } from '../../boardImages'
import { archiveClue, findOrCreateClue, listClues, updateClueText } from '../../clueBank'
import {
  checkAnswer,
  checkClue,
  filterClues,
  MAX_ALT_LENGTH,
  MAX_ANSWER_LENGTH,
  MAX_CLUE_LENGTH,
} from '../../clueBankRules'
import { cx } from '../../cx'
import { useAuthorCopy } from './authorCopy'
import { toMessage } from './messages'
import Msg from './Msg'
import SectionLoadFailed from './SectionLoadFailed'
import { useReturnFocus } from './useReturnFocus'
import { BTN, BTN_GHOST } from './ui'

const VISUALLY_HIDDEN = { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }

// The limit, shown while typing; over it, the counter turns into the error instead of cutting the text.
function Count({ id, text, max }) {
  const a = useAuthorCopy()
  const over = text.trim().length > max
  // The visible counter changes on every key, so only the limit message is announced (once, by the status).
  return (
    <>
      <span id={id} aria-hidden="true" className={over ? 'au-error' : 'au-hint'}>
        {over ? a.clues.tooLong(max) : a.clues.count(text.length, max)}
      </span>
      <span aria-live="polite" style={VISUALLY_HIDDEN}>
        {over ? a.clues.tooLong(max) : ''}
      </span>
    </>
  )
}

// `onAdded(row)` returns true when that clue was already listed.
function AddForm({ onAdded }) {
  const a = useAuthorCopy()
  const [clue, setClue] = useState('')
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [existing, setExisting] = useState(false)

  async function add(e) {
    e.preventDefault()
    const failed = [checkClue(clue), checkAnswer(answer)].find((check) => check.error)
    if (failed) {
      // The counter already shows (and announces) the clue limit.
      setError(failed.reason === 'clueTooLong' ? null : { key: failed.reason })
      return
    }
    setBusy(true)
    setError(null)
    setExisting(false)
    const { data, error: err } = await findOrCreateClue({ clue, answer })
    setBusy(false)
    if (err) {
      setError(toMessage(err))
      return
    }
    setExisting(onAdded(data))
    setClue('')
    setAnswer('')
  }

  return (
    <form onSubmit={add} className="lp-card au-form">
      <div className="au-field au-field--grow">
        <label className="au-field">
          {a.clues.clue}
          <input
            value={clue}
            disabled={busy}
            dir="auto"
            aria-describedby="clue-count"
            onChange={(e) => setClue(e.target.value)}
            className="au-input"
          />
        </label>
        <Count id="clue-count" text={clue} max={MAX_CLUE_LENGTH} />
      </div>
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
      {existing && <p role="status">{a.clues.exists}</p>}
    </form>
  )
}

// `found` is { id }, a new object for each re-add, so the row is scrolled to again.
function ClueRow({ row, found, onChanged, onArchived }) {
  const highlighted = found?.id === row.id
  const a = useAuthorCopy()
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(row.clue)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const editButton = useReturnFocus(editing)
  const archiveButton = useReturnFocus(confirming)
  const item = useRef(null)
  // A re-added clue is shown where it already is: scroll to it and mark it.
  useEffect(() => {
    if (highlighted) item.current?.scrollIntoView({ block: 'nearest' })
  }, [found]) // eslint-disable-line react-hooks/exhaustive-deps -- only a new re-add scrolls

  async function save() {
    if (text.trim() === row.clue) {
      setEditing(false)
      return
    }
    setBusy(true)
    setError(null)
    const { data, error: err } = await updateClueText(row.id, text, Boolean(row.image))
    setBusy(false)
    if (err) {
      // The counter already shows (and announces) the clue limit.
      if (err.reason !== 'clueTooLong') setError(toMessage(err))
      return
    }
    // Archived in another tab meanwhile: the edit is saved but the clue is out of the list, so say so.
    if (data.archived_at) {
      onArchived(row.id, { key: 'clueArchivedMeanwhile' })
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

  function onEditKey(e) {
    if (e.nativeEvent.isComposing || busy) return
    if (e.key === 'Enter') {
      e.preventDefault()
      save()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      cancelEdit()
    }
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
    <li ref={item} className={cx('lp-card lp-row', highlighted && 'au-row--found')}>
      {row.image && <img className="au-thumb" src={imageUrl(row.image)} alt={row.clue || a.form.pictureOption} />}
      {editing ? (
        <input
          value={text}
          disabled={busy}
          dir="auto"
          aria-label={a.clues.editLabel}
          aria-describedby={`edit-count-${row.id}`}
          // eslint-disable-next-line jsx-a11y/no-autofocus -- inline edit input opens on a user click; focus is the expected result
          autoFocus
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onEditKey}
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
      {editing && <Count id={`edit-count-${row.id}`} text={text} max={row.image ? MAX_ALT_LENGTH : MAX_CLUE_LENGTH} />}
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
  const [notice, setNotice] = useState(null) // e.g. an edited clue found to be archived
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [found, setFound] = useState(null) // { id } of a clue that was added again

  useEffect(() => {
    listClues().then(({ data, error: e }) => (e ? setError(e.message) : setClues(data)))
  }, [])

  const shown = useMemo(() => (clues ? filterClues(clues, query) : []), [clues, query])

  if (error) return <SectionLoadFailed message={a.clues.loadError} detail={error} />
  if (!clues) return <p role="status">{a.loading}</p>

  // A re-added pair is already listed (find-or-create returns the same row): replace, never duplicate.
  // It keeps its place, and the search is cleared so that it shows.
  const added = (row) => {
    const listed = clues.some((c) => c.id === row.id)
    setFound(listed ? { id: row.id } : null)
    if (listed) setQuery('')
    else setClues((cs) => [row, ...cs])
    return listed
  }

  return (
    <div className="au-stack">
      <AddForm onAdded={added} />
      {notice && (
        <p role="status">
          <Msg m={notice} />
        </p>
      )}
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
              found={found}
              onChanged={(next) => {
                setNotice(null)
                setClues((cs) => cs.map((c) => (c.id === next.id ? next : c)))
              }}
              onArchived={(id, message = null) => {
                setNotice(message)
                setClues((cs) => cs.filter((c) => c.id !== id))
              }}
            />
          ))}
        </ul>
      )}
    </div>
  )
}
