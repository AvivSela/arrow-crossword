// @ts-check
// The "My boards" section of /me/boards. RLS also returns public rows, so the query filters by owner.

import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/useAuth'
import { supabase } from '../../supabaseClient'
import { MAX_SIZE } from '../../boardRender'
import { cleanTitle } from '../../ipuz'
import { hasVisibleText } from '../../clueBankRules'
import { MAX_TITLE_LENGTH } from '../../validateBoard'
import { blankCells } from './boardCells'
import { useAuthorCopy } from './authorCopy'
import { forkBoard, importBoard } from './boardActions'
import { formatAgo } from './relativeTime'
import { clearDraft } from '../../localDrafts'
import { ImportFile, ImportPreview } from './ImportBoard'
import { insertMessage, toMessage } from './messages'
import Msg from './Msg'
import { readImportFile } from './readImportFile'
import SectionLoadFailed from './SectionLoadFailed'
import { useNavigateWhileMounted } from './useNavigateWhileMounted'
import { useReturnFocus } from './useReturnFocus'
import { BTN, BTN_GHOST } from './ui'
import { cx } from '../../cx'

/** @import { User } from '@supabase/supabase-js' */
/** @import { BoardsRow } from '../../dbTypes.js' */
/** @import { AuthorCopy } from '../../types.js' */
/** @import { Preview } from './ImportBoard' */
/** @import { Message } from './Msg' */

/** @typedef {Pick<BoardsRow, 'id' | 'title' | 'status' | 'listed' | 'rows' | 'cols' | 'updated_at'>} ListedBoard */
/** @typedef {{ type: 'preview', key: number, preview: Preview }} PreviewCard */

const clampSize = (/** @type {number} */ n) => Math.min(MAX_SIZE, Math.max(1, Math.round(n) || 1))

/** @type {[Intl.RelativeTimeFormatUnit, number][]} */
const UNITS = [
  ['day', 86400],
  ['hour', 3600],
  ['minute', 60],
]

// The server's limit (boards_quota in supabase/), checked before an import so that it does not leave clues behind.
const MAX_BOARDS = 50

const startOfDay = (/** @type {number | string} */ time) => new Date(time).setHours(0, 0, 0, 0)

/** @param {string} iso @param {AuthorCopy} copy */
function relativeTime(iso, { lang, boards }) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  const unit = UNITS.find(([, size]) => s >= size)
  if (!unit) return boards.justNow
  const [name, size] = unit
  // Days are counted on the calendar, so "yesterday" is never two days back.
  const count =
    name === 'day' ? Math.round((startOfDay(Date.now()) - startOfDay(iso)) / (size * 1000)) : Math.floor(s / size)
  return formatAgo(lang, count, name)
}

/** @satisfies {Record<string, (board: ListedBoard) => boolean>} */
const FILTERS = {
  all: () => true,
  drafts: (/** @type {ListedBoard} */ board) => board.status === 'draft',
  // A taken-down board was published.
  published: (/** @type {ListedBoard} */ board) => board.status !== 'draft',
}

// Board writes still on their way, kept outside the list: one opened meanwhile (the user switched section and came
// back) waits for them, so it shows their result and cannot repeat them.
const pendingWrites = /** @type {Set<Promise<unknown>>} */ (new Set())
/** @template T @param {PromiseLike<T>} write */
function tracked(write) {
  const promise = Promise.resolve(write)
  const done = () => pendingWrites.delete(promise)
  pendingWrites.add(promise)
  promise.then(done, done)
  return promise
}

// `busy` is the page's, which also turns off the buttons that would close the form while Create is saving.
/**
 * @param {{
 *   titleRef: import('react').Ref<HTMLInputElement>,
 *   busy: boolean,
 *   setBusy: (busy: boolean) => void,
 *   onCreate: () => void,
 *   onCancel: () => void,
 * }} props
 */
function NewBoardForm({ titleRef, busy, setBusy, onCreate, onCancel }) {
  const navigate = useNavigateWhileMounted()
  const a = useAuthorCopy()
  const [title, setTitle] = useState('')
  // '' while a size field is empty.
  const [rows, setRows] = useState(/** @type {number | ''} */ (5))
  const [cols, setCols] = useState(/** @type {number | ''} */ (5))
  const [error, setError] = useState(/** @type {(Message & { text?: string }) | null} */ (null))

  /** @param {import('react').FormEvent} e */
  async function create(e) {
    e.preventDefault()
    onCreate()
    const t = title.trim()
    if (!hasVisibleText(t)) {
      setError({ key: 'titleRequired' })
      return
    }
    // Checked here, not by the browser, whose message is in the browser's language.
    if (
      ![rows, cols].every(
        (n) => Number.isInteger(n) && /** @type {number} */ (n) >= 1 && /** @type {number} */ (n) <= MAX_SIZE
      )
    ) {
      setError({ text: a.boards.form.sizeError(MAX_SIZE) })
      return
    }
    // Both are integers after the check above.
    const r = clampSize(/** @type {number} */ (rows))
    const c = clampSize(/** @type {number} */ (cols))
    setBusy(true)
    setError(null)
    const { data, error: err } = await tracked(
      supabase
        .from('boards')
        .insert({ title: t, rows: r, cols: c, cells: blankCells(r, c), placements: [] })
        .select('id')
        .single()
    )
    if (err) {
      setError(insertMessage(err))
      setBusy(false)
    } else {
      navigate(`/author/${data.id}`)
    }
  }

  /** @param {string} label @param {number | ''} value @param {(value: number | '') => void} set */
  const size = (label, value, set) => (
    <label className="au-field">
      {label}
      <input
        type="number"
        min={1}
        max={MAX_SIZE}
        aria-describedby="size-hint"
        value={value}
        disabled={busy}
        className="au-input au-input--num"
        // A tap selects the old size, so typed digits replace it. Not onFocus: the field may have focus already.
        onClick={(e) => e.currentTarget.select()}
        onChange={(e) => set(e.target.value === '' ? '' : Number(e.target.value))}
      />
    </label>
  )

  return (
    <form onSubmit={create} noValidate className="lp-card au-form">
      <label className="au-field au-field--grow">
        {a.boards.form.title}
        <input
          ref={titleRef}
          value={title}
          disabled={busy}
          maxLength={MAX_TITLE_LENGTH}
          dir="auto"
          // eslint-disable-next-line jsx-a11y/no-autofocus -- the form opens on a user click; focus is the expected result
          autoFocus
          onChange={(e) => setTitle(e.target.value)}
          className="au-input"
        />
      </label>
      {size(a.boards.form.rows, rows, setRows)}
      {size(a.boards.form.cols, cols, setCols)}
      <p id="size-hint" className="au-hint">
        {a.boards.form.sizeHint(MAX_SIZE)}
      </p>
      <div className="au-bar">
        <button type="submit" disabled={busy} className={BTN}>
          {a.boards.form.create}
        </button>
        <button type="button" disabled={busy} onClick={onCancel} className={BTN_GHOST}>
          {a.cancel}
        </button>
      </div>
      {error && (
        <p role="alert" className="au-error">
          {error.text ?? <Msg m={error} />}
        </p>
      )}
    </form>
  )
}

/** @param {{ board: ListedBoard }} props */
function Badge({ board }) {
  const a = useAuthorCopy()
  const published = board.status === 'published'
  const key = published ? (board.listed ? 'publishedListed' : 'publishedUnlisted') : board.status
  return (
    <span className={cx('lp-badge', published && 'lp-badge--on')}>
      {a.boards.status[/** @type {keyof AuthorCopy['boards']['status']} */ (key)] ?? key}
    </span>
  )
}

/** @param {{ board: ListedBoard, hidden: boolean, onDeleted: (id: string) => void }} props */
function BoardRow({ board, hidden, onDeleted }) {
  const navigate = useNavigateWhileMounted()
  const a = useAuthorCopy()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(/** @type {Message | null} */ (null))
  const deleteButton = useReturnFocus(confirming)

  async function remove() {
    setBusy(true)
    setError(null)
    // RLS turns a refused delete into zero rows rather than an error, so ask for the row back.
    const { data, error: e } = await tracked(supabase.from('boards').delete().eq('id', board.id).select('id'))
    if (e) setError(toMessage(e))
    else if (!data?.length) setError({ key: 'deleteFailed' })
    else {
      clearDraft(board.id)
      onDeleted(board.id)
      return
    }
    setBusy(false)
  }

  async function fork() {
    setBusy(true)
    setError(null)
    const result = await tracked(forkBoard(board.id))
    if (result.error) {
      setError(result.error)
      setBusy(false)
    } else navigate(`/author/${result.id}`)
  }

  const published = board.status === 'published'
  const title = board.title || a.boards.untitled

  return (
    <li className="lp-card lp-row" hidden={hidden}>
      {/* A published board's title leads to its public page; the others have only the editor. */}
      <Link to={published ? `/b/${board.id}` : `/author/${board.id}`} className="lp-row__title">
        <bdi>{title}</bdi>
      </Link>
      <bdi className="au-meta">
        {board.rows}×{board.cols}
      </bdi>
      <Badge board={board} />
      <span className="au-meta">{relativeTime(board.updated_at, a)}</span>
      {board.status === 'draft' &&
        (confirming ? (
          <span className="au-confirm">
            <span>{a.boards.confirmDelete}</span>
            <button type="button" onClick={remove} disabled={busy} className={BTN}>
              {a.boards.delete}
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
        ) : (
          <button type="button" ref={deleteButton} onClick={() => setConfirming(true)} className={BTN_GHOST}>
            {a.boards.delete}
          </button>
        ))}
      {published && (
        <>
          <Link to={`/author/${board.id}`} className={BTN_GHOST} aria-label={a.boards.viewLabel(title)}>
            {a.boards.view}
          </Link>
          <button type="button" onClick={fork} disabled={busy} className={BTN_GHOST}>
            {a.boards.fork}
          </button>
        </>
      )}
      {error && (
        <p role="alert" className="au-error">
          <Msg m={error} />
        </p>
      )}
    </li>
  )
}

export default function MyBoardsPage() {
  // RequireAuth renders this page only for a signed-in user.
  const { user } = /** @type {{ user: User }} */ (useAuth())
  const a = useAuthorCopy()
  const [boards, setBoards] = useState(/** @type {ListedBoard[] | null} */ (null))
  const [error, setError] = useState(/** @type {{ detail: string } | null} */ (null))
  // The one open card: null, { type: 'new' } or { type: 'preview', key, preview }.
  const [card, setCard] = useState(/** @type {{ type: 'new' } | PreviewCard | null} */ (null))
  const [refusal, setRefusal] = useState(
    /** @type {{ key: string, clue?: { n: number, text: string } } | null} */ (null)
  )
  const [busy, setBusy] = useState(false)
  const [importError, setImportError] = useState(/** @type {Message | null} */ (null))
  const navigate = useNavigateWhileMounted()
  const [filter, setFilter] = useState(/** @type {keyof typeof FILTERS} */ ('all'))
  const newButton = useRef(/** @type {HTMLButtonElement | null} */ (null))
  const importButton = useRef(/** @type {HTMLButtonElement | null} */ (null))
  const newTitle = useRef(/** @type {HTMLInputElement | null} */ (null))
  // Counts the actions on the cards: a file still being read when another one follows is dropped.
  const actions = useRef(0)

  useEffect(() => {
    let active = true
    Promise.allSettled([...pendingWrites])
      .then(() =>
        supabase
          .from('boards')
          .select('id, title, status, listed, rows, cols, updated_at')
          .eq('owner_id', user.id)
          .order('updated_at', { ascending: false })
      )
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

  if (error) return <SectionLoadFailed message={a.boards.loadError} detail={error.detail} />
  if (!boards) return <p role="status">{a.loading}</p>

  const matches = FILTERS[filter]

  function nextAction() {
    setRefusal(null)
    setImportError(null)
    return ++actions.current
  }

  /** @param {string} title */
  async function importFile(title) {
    if (busy) return
    nextAction()
    // Cleaned like a title from a file: the database refuses direction marks, and only after the clues are saved.
    const t = cleanTitle(title.replace(/[\r\n\t]/g, ' ')).trim()
    if (!hasVisibleText(t)) return setImportError({ key: 'titleRequired' })
    // `boards` and `card` are set wherever the preview, which calls this, is shown.
    if (/** @type {ListedBoard[]} */ (boards).length >= MAX_BOARDS) return setImportError({ key: 'boardLimit' })
    const { draft, leftOut } = /** @type {PreviewCard} */ (card).preview
    setBusy(true)
    // Here rather than in the card: the import goes on if the author leaves the page.
    const warn = (/** @type {BeforeUnloadEvent} */ e) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    const result = await tracked(importBoard(draft, t, leftOut.pictures)).finally(() =>
      window.removeEventListener('beforeunload', warn)
    )
    if (result.error) {
      setImportError(result.error)
      setBusy(false)
    } else {
      // useDraftRestore reads this state for the editor's notice.
      navigate(`/author/${result.id}`, {
        state: { imported: { pictures: leftOut.pictures, textKept: result.textKept } },
      })
    }
  }

  function openNew() {
    nextAction()
    if (card?.type === 'new') /** @type {HTMLInputElement} */ (newTitle.current).focus()
    else setCard({ type: 'new' })
  }

  /** @param {import('react').RefObject<HTMLButtonElement | null>} opener */
  function close(opener) {
    nextAction()
    setCard(null)
    ;/** @type {HTMLButtonElement} */ (opener.current).focus()
  }

  /** @param {File} file */
  async function choose(file) {
    const action = nextAction()
    const result = await readImportFile(file)
    if (action !== actions.current) return
    if (result.error) setRefusal(result.error)
    else setCard({ type: 'preview', key: action, preview: result })
  }

  return (
    <div className="au-stack">
      <div className="au-bar">
        <button type="button" ref={newButton} disabled={busy} onClick={openNew} className={BTN}>
          {a.boards.newBoard}
        </button>
        <ImportFile buttonRef={importButton} disabled={busy} refusal={refusal} onFile={choose} />
      </div>
      {card?.type === 'new' && (
        <NewBoardForm
          titleRef={newTitle}
          busy={busy}
          setBusy={setBusy}
          onCreate={nextAction}
          onCancel={() => close(newButton)}
        />
      )}
      {card?.type === 'preview' && (
        <ImportPreview
          key={card.key}
          preview={card.preview}
          busy={busy}
          error={importError}
          onImport={importFile}
          onCancel={() => close(importButton)}
        />
      )}
      {boards.length === 0 ? (
        <p>{a.boards.empty}</p>
      ) : (
        <>
          <div className="au-bar" role="group" aria-label={a.boards.filter.label}>
            {
              /** @type {(keyof typeof FILTERS)[]} */ (Object.keys(FILTERS)).map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={filter === id}
                  onClick={() => setFilter(id)}
                  className={cx(BTN_GHOST, 'au-filter')}
                >
                  {a.boards.filter[id]}
                </button>
              ))
            }
          </div>
          {!boards.some(matches) && <p>{a.boards.filter.none[/** @type {'drafts' | 'published'} */ (filter)]}</p>}
          {/* Rows the filter leaves out stay mounted, so a write under way in one is not forgotten. */}
          <ul className="lp-list">
            {boards.map((b) => (
              <BoardRow
                key={b.id}
                board={b}
                hidden={!matches(b)}
                onDeleted={(id) => setBoards((bs) => /** @type {ListedBoard[]} */ (bs).filter((x) => x.id !== id))}
              />
            ))}
          </ul>
        </>
      )}
      {/* The local (unsaved) editor is registered only under `vite dev` (AuthorRoutes). */}
      {import.meta.env.DEV && (
        <div className="au-bar">
          <Link to="/author/local">{a.boards.localEditor}</Link>
        </div>
      )}
    </div>
  )
}
