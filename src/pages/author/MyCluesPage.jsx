// @ts-check
// The "My clues" section of /me/clues: the author's clue bank. The answer is read-only after creation (a different
// answer is a new clue).

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { imageUrl } from '../../boardImages'
import {
  archiveClue,
  findOrCreateClue,
  listArchivedClues,
  listClues,
  restoreClue,
  updateClueText,
} from '../../clueBank'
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

/** @import { ClueBankRow } from '../../dbTypes.js' */
/** @import { AppError } from '../../types.js' */
/** @import { Message } from './Msg' */

/** @type {import('react').CSSProperties} */
const VISUALLY_HIDDEN = { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }

// The limit, shown while typing; over it, the counter turns into the error instead of cutting the text.
/** @param {{ id: string, text: string, max: number }} props */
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

/** @param {{ row: ClueBankRow }} props */
function Thumb({ row }) {
  const a = useAuthorCopy()
  return row.image ? (
    <img className="au-thumb" src={imageUrl(row.image)} alt={row.clue || a.form.pictureOption} />
  ) : null
}

/** @param {{ row: ClueBankRow, id?: string }} props */
function Answer({ row, id }) {
  const a = useAuthorCopy()
  return (
    <>
      <span id={id} className="au-answer">
        <bdi lang="he">{row.answer}</bdi>
      </span>
      <span className="au-meta">{a.clues.letters(row.length)}</span>
    </>
  )
}

// `onAdded(row)` returns true when that clue was already listed.
/** @param {{ archiving: boolean, onAdded: (row: ClueBankRow) => boolean, onBusy: (busy: boolean) => void }} props */
function AddForm({ archiving, onAdded, onBusy }) {
  const a = useAuthorCopy()
  const [clue, setClue] = useState('')
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(/** @type {Message | null} */ (null))
  const [existing, setExisting] = useState(false)
  // The list can change while the request runs, so the response goes to the latest onAdded.
  const latestOnAdded = useRef(onAdded)
  useLayoutEffect(() => {
    latestOnAdded.current = onAdded
  })

  /** @param {import('react').FormEvent} e */
  async function add(e) {
    e.preventDefault()
    const failed = [checkClue(clue), checkAnswer(answer)].find((check) => check.error)
    if (failed) {
      // The counter already shows (and announces) the clue limit.
      setError(failed.reason === 'clueTooLong' ? null : { key: failed.reason })
      return
    }
    setBusy(true)
    onBusy(true)
    setError(null)
    setExisting(false)
    const { data, error: err } = await findOrCreateClue({ clue, answer })
    setBusy(false)
    onBusy(false)
    if (err) {
      setError(toMessage(err))
      return
    }
    setExisting(latestOnAdded.current(data))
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
      <button type="submit" disabled={busy || archiving} className={BTN}>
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
// An add and an archive never overlap (`adding` here, `archiving` on the form): the add may read the clue before
// the archive lands, and would then list it again.
/**
 * @param {{
 *   row: ClueBankRow,
 *   found: { id: string } | null,
 *   adding: boolean,
 *   onArchiving: (running: boolean) => void,
 *   onChanged: (row: ClueBankRow) => void,
 *   onArchived: (id: string, message?: Message | null) => void,
 * }} props
 */
function ClueRow({ row, found, adding, onArchiving, onChanged, onArchived }) {
  const highlighted = found?.id === row.id
  const a = useAuthorCopy()
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(row.clue)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(/** @type {Message | null} */ (null))
  const editButton = useReturnFocus(editing)
  const archiveButton = useReturnFocus(confirming)
  const item = useRef(/** @type {HTMLLIElement | null} */ (null))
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
    // The clue rules' refusal or the update's response; each has `data` or `error`.
    const { data, error: err } = /** @type {{ data: ClueBankRow, error: null } | { data: null, error: AppError }} */ (
      await updateClueText(row.id, text, Boolean(row.image))
    )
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
    onArchiving(true)
    const { data, error: err } = await archiveClue(row.id)
    onArchiving(false)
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

  /** @param {import('react').KeyboardEvent} e */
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
        <button type="button" onClick={archive} disabled={busy || adding} className={BTN}>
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
      <Thumb row={row} />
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
      <Answer row={row} />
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

/** @param {{ row: ClueBankRow, onRestoring: () => void, onRestored: (row: ClueBankRow) => void }} props */
function ArchivedRow({ row, onRestoring, onRestored }) {
  const a = useAuthorCopy()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(/** @type {Message | null} */ (null))

  // aria-disabled rather than disabled, so a failed restore leaves focus on the button.
  async function restore() {
    if (busy) return
    setBusy(true)
    setError(null)
    onRestoring()
    // RLS turns a refused update into zero rows rather than an error.
    const { data, error: err } = await restoreClue(row.id)
    if (data?.length) {
      onRestored(data[0])
      return
    }
    setError(err ? toMessage(err) : { key: 'restoreFailed' })
    setBusy(false)
  }

  return (
    <li className="lp-card lp-row">
      <Thumb row={row} />
      <span id={`archived-${row.id}`} className="au-cluetext">
        <bdi>{row.clue}</bdi>
      </span>
      <Answer row={row} id={`archived-answer-${row.id}`} />
      <button
        type="button"
        onClick={restore}
        aria-disabled={busy}
        aria-describedby={`archived-${row.id} archived-answer-${row.id}`}
        className={BTN_GHOST}
      >
        {a.clues.restore}
      </button>
      {error && (
        <p role="alert" className="au-error">
          <Msg m={error} />
        </p>
      )}
    </li>
  )
}

// The archived clues, read when the list is opened and again after `changes` (a clue archived or added meanwhile).
/** @param {{ changes: number, onRestored: (row: ClueBankRow) => void }} props */
function ArchivedClues({ changes, onRestored }) {
  const a = useAuthorCopy()
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState(/** @type {ClueBankRow[] | null} */ (null))
  const [error, setError] = useState(/** @type {Message | null} */ (null))
  const [restored, setRestored] = useState(false)
  const toggle = useRef(/** @type {HTMLButtonElement | null} */ (null))
  const list = useRef(/** @type {HTMLUListElement | null} */ (null))
  // The place of a restored row: focus goes to the button that takes it.
  const focusAt = useRef(/** @type {number | null} */ (null))

  useEffect(() => {
    if (!open) return
    let current = true // a later read, or closing the list, makes this answer stale
    listArchivedClues().then(({ data, error: err }) => {
      if (!current) return
      setError(err ? toMessage(err) : null)
      if (!err) setRows(data)
    })
    return () => {
      current = false
    }
  }, [open, changes])

  useEffect(() => {
    const at = focusAt.current
    focusAt.current = null
    // Only when the focus went away with the row, never from somewhere the author has moved to.
    if (at === null || document.activeElement !== document.body) return
    const buttons = list.current?.querySelectorAll('button') ?? []
    const next = buttons[Math.min(at, buttons.length - 1)] ?? toggle.current
    ;/** @type {HTMLButtonElement} */ (next).focus()
  }, [rows])

  function flip() {
    setOpen(!open)
    setRows(null)
    setError(null)
    setRestored(false)
  }

  return (
    <div className="au-stack">
      <div className="au-bar">
        <button type="button" ref={toggle} onClick={flip} aria-expanded={open} className={BTN_GHOST}>
          {a.clues.archived}
        </button>
      </div>
      {open && (
        <>
          {error && (
            <p role="alert" className="au-error">
              {a.clues.archivedLoadError} <Msg m={error} />
            </p>
          )}
          <p role="status">
            {!rows && !error && a.loading}
            {restored && a.clues.restored} {rows?.length === 0 && a.clues.noArchived}
          </p>
          {
            /** @type {number} */ (rows?.length) > 0 && (
              <ul ref={list} className="lp-list">
                {
                  /** @type {ClueBankRow[]} */ (rows).map((r, i) => (
                    <ArchivedRow
                      key={r.id}
                      row={r}
                      onRestoring={() => setRestored(false)}
                      onRestored={(next) => {
                        focusAt.current = i
                        setRestored(true)
                        setRows((rs) => rs && rs.filter((c) => c.id !== next.id))
                        onRestored(next)
                      }}
                    />
                  ))
                }
              </ul>
            )
          }
        </>
      )}
    </div>
  )
}

export default function MyCluesPage() {
  const a = useAuthorCopy()
  const [clues, setClues] = useState(/** @type {ClueBankRow[] | null} */ (null))
  const [notice, setNotice] = useState(/** @type {Message | null} */ (null)) // e.g. an edited clue found to be archived
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [found, setFound] = useState(/** @type {{ id: string } | null} */ (null)) // { id } of a clue that was added again
  const [adding, setAdding] = useState(false)
  const [archiving, setArchiving] = useState(0) // archive requests running; several rows can be at once
  const [changes, setChanges] = useState(0) // counts what may have altered the archived list

  useEffect(() => {
    listClues().then(({ data, error: e }) => (e ? setError(e.message) : setClues(data)))
  }, [])

  const shown = useMemo(() => (clues ? filterClues(clues, query) : []), [clues, query])

  if (error) return <SectionLoadFailed message={a.clues.loadError} detail={error} />
  if (!clues) return <p role="status">{a.loading}</p>

  // A re-added pair may be listed already (find-or-create returns the same row): it stays in its place, marked, and the
  // search is cleared so that it shows.
  const added = (/** @type {ClueBankRow} */ row) => {
    setChanges((n) => n + 1) // adding an archived pair again restores it
    const listed = clues.some((c) => c.id === row.id)
    setFound(listed ? { id: row.id } : null)
    if (listed) setQuery('')
    else setClues((cs) => [row, .../** @type {ClueBankRow[]} */ (cs)])
    return listed
  }

  return (
    <div className="au-stack">
      <AddForm archiving={archiving > 0} onAdded={added} onBusy={setAdding} />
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
              adding={adding}
              onArchiving={(running) => setArchiving((n) => n + (running ? 1 : -1))}
              onChanged={(next) => {
                setNotice(null)
                setClues((cs) => /** @type {ClueBankRow[]} */ (cs).map((c) => (c.id === next.id ? next : c)))
              }}
              onArchived={(id, message = null) => {
                setNotice(message)
                setClues((cs) => /** @type {ClueBankRow[]} */ (cs).filter((c) => c.id !== id))
                setChanges((n) => n + 1)
              }}
            />
          ))}
        </ul>
      )}
      <ArchivedClues
        changes={changes}
        onRestored={(row) => {
          setNotice(null)
          setQuery('') // so that the restored clue shows
          // It may still be listed: archived in another tab, or added again meanwhile.
          setClues((cs) => [row, .../** @type {ClueBankRow[]} */ (cs).filter((c) => c.id !== row.id)])
        }}
      />
    </div>
  )
}
