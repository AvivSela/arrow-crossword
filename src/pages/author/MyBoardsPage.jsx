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
import { insertMessage, toMessage } from './messages'
import Msg from './Msg'
import { useReturnFocus } from './useReturnFocus'
import { BTN, BTN_GHOST } from './ui'
import { cx } from '../../cx'
import { watchWrite } from '../../supabaseErrors'

const clampSize = (n) => Math.min(MAX_SIZE, Math.max(1, Math.round(n) || 1))

const UNITS = [
  ['day', 86400],
  ['hour', 3600],
  ['minute', 60],
]

const startOfDay = (time) => new Date(time).setHours(0, 0, 0, 0)

function relativeTime(iso, { lang, boards }) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  const unit = UNITS.find(([, size]) => s >= size)
  if (!unit) return boards.justNow
  const [name, size] = unit
  // Days are counted on the calendar, so "yesterday" is never two days back.
  const count =
    name === 'day' ? Math.round((startOfDay(Date.now()) - startOfDay(iso)) / (size * 1000)) : Math.floor(s / size)
  // 'auto' reads naturally in Hebrew; with 'always' one hour comes out as "לפני שעה (1)".
  return new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }).format(-count, name)
}

function NewBoardForm({ onCancel }) {
  const navigate = useNavigate()
  const a = useAuthorCopy()
  const [title, setTitle] = useState('')
  const [rows, setRows] = useState(5)
  const [cols, setCols] = useState(5)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function create(e) {
    e.preventDefault()
    const t = title.trim()
    if (!t) {
      setError({ key: 'titleRequired' })
      return
    }
    const r = clampSize(rows)
    const c = clampSize(cols)
    setBusy(true)
    setError(null)
    const { data, error: err } = await supabase
      .from('boards')
      .insert({ title: t, rows: r, cols: c, cells: blankCells(r, c), placements: [] })
      .select('id')
      .single()
    if (err) {
      setError(insertMessage(err))
      setBusy(false)
    } else {
      navigate(`/author/${data.id}`)
    }
  }

  const size = (label, value, set) => (
    <label className="au-field">
      {label}
      <input
        type="number"
        min={1}
        max={MAX_SIZE}
        value={value}
        disabled={busy}
        className="au-input au-input--num"
        onChange={(e) => set(e.target.value === '' ? '' : Number(e.target.value))}
      />
    </label>
  )

  return (
    <form onSubmit={create} className="lp-card au-form">
      <label className="au-field au-field--grow">
        {a.boards.form.title}
        <input
          value={title}
          disabled={busy}
          maxLength={100}
          dir="auto"
          // eslint-disable-next-line jsx-a11y/no-autofocus -- the form opens on a user click; focus is the expected result
          autoFocus
          onChange={(e) => setTitle(e.target.value)}
          className="au-input"
        />
      </label>
      {size(a.boards.form.rows, rows, setRows)}
      {size(a.boards.form.cols, cols, setCols)}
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
          <Msg m={error} />
        </p>
      )}
    </form>
  )
}

function Badge({ board }) {
  const a = useAuthorCopy()
  const published = board.status === 'published'
  const key = published ? (board.listed ? 'publishedListed' : 'publishedUnlisted') : board.status
  return <span className={cx('lp-badge', published && 'lp-badge--on')}>{a.boards.status[key] ?? key}</span>
}

function BoardRow({ board, onDeleted }) {
  const navigate = useNavigate()
  const a = useAuthorCopy()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const deleteButton = useReturnFocus(confirming)

  async function remove() {
    setBusy(true)
    setError(null)
    // RLS turns a refused delete into zero rows rather than an error, so ask for the row back.
    const { data, error: e } = await supabase.from('boards').delete().eq('id', board.id).select('id')
    if (e) setError(toMessage(e))
    else if (!data?.length) setError({ key: 'deleteFailed' })
    else {
      onDeleted(board.id)
      return
    }
    setBusy(false)
  }

  async function fork() {
    setBusy(true)
    setError(null)
    const result = await forkBoard(board.id)
    if (result.error) {
      setError(result.error)
      setBusy(false)
    } else navigate(`/author/${result.id}`)
  }

  return (
    <li className="lp-card lp-row">
      <Link to={`/author/${board.id}`} className="lp-row__title">
        <bdi>{board.title || a.boards.untitled}</bdi>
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
      {board.status === 'published' && (
        <button type="button" onClick={fork} disabled={busy} className={BTN_GHOST}>
          {a.boards.fork}
        </button>
      )}
      {error && (
        <p role="alert" className="au-error">
          <Msg m={error} />
        </p>
      )}
    </li>
  )
}

export default function MyBoardsPage({ localEditor }) {
  const { user, signOut } = useAuth()
  const a = useAuthorCopy()
  const [boards, setBoards] = useState(null)
  const [error, setError] = useState(null)
  const [creating, setCreating] = useState(false)
  const [signOutFailed, setSignOutFailed] = useState(false)
  const newButton = useReturnFocus(creating)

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

  function leave() {
    setSignOutFailed(false)
    // Success needs nothing here: the sign-in prompt replaces this page.
    watchWrite('signOut', signOut(), () => setSignOutFailed(true))
  }

  if (error) return <LoadError title={a.boards.loadError} detail={error.detail} />
  if (!boards) return <Loading />

  return (
    <section className="lp-intro lp-section">
      <h1 className="lp-title lp-title--block">{a.boards.title}</h1>
      <div className="au-stack">
        <p className="au-meta">
          {a.boards.signedInAs} <bdi>{user.email}</bdi>
        </p>
        <div className="au-bar">
          {!creating && (
            <button type="button" ref={newButton} onClick={() => setCreating(true)} className={BTN}>
              {a.boards.newBoard}
            </button>
          )}
          <Link to="/author/clues" className={BTN_GHOST}>
            {a.boards.cluesLink}
          </Link>
        </div>
        {creating && <NewBoardForm onCancel={() => setCreating(false)} />}
        {boards.length === 0 ? (
          <p>{a.boards.empty}</p>
        ) : (
          <ul className="lp-list">
            {boards.map((b) => (
              <BoardRow key={b.id} board={b} onDeleted={(id) => setBoards((bs) => bs.filter((x) => x.id !== id))} />
            ))}
          </ul>
        )}
        <div className="au-bar">
          {localEditor && <Link to="/author/local">{a.boards.localEditor}</Link>}
          <button type="button" onClick={leave} className="lp-link-btn">
            {a.boards.signOut}
          </button>
        </div>
        {signOutFailed && (
          <p role="alert" className="au-error">
            {a.boards.signOutFailed}
          </p>
        )}
      </div>
    </section>
  )
}
