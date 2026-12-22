// Route /author/:boardId: loads a board the signed-in author owns, edits it in
// <BoardEditor> and autosaves it. A non-draft row opens read-only. Saves are
// debounced and guarded by `updated_at` (optimistic concurrency, design §4.5): zero
// rows updated means the row changed elsewhere, so autosave stops until the author
// reloads or overwrites. Every change is also mirrored to localStorage
// (`author:draft:${id}`) as a safety net for failed saves and closed tabs.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { isPermanentWrite } from '../../supabaseErrors.js'
import { supabase } from '../../supabaseClient'
import { useAuth } from '../../auth/useAuth'
import { fromRow, toRow } from '../../boardDrafts'
import { findOrCreateClue, listAllForResolution } from '../../clueBank'
import { uploadImage } from '../../boardImages'
import { lastUsedById } from '../../clueBankRules'
import { validateBoard } from '../../validateBoard'
import { withClueRequirement } from './requireClue'
import { boardToSql, toBoardRow } from '../../boardSql'
import { canWriteDrafts, DRAFT_PREFIX } from '../../localDrafts'
import { LoadError, Loading, NotFound } from '../Message'
import { useAuthorCopy } from './authorCopy'
import BoardEditor from './BoardEditor'
import PublishedTextForm from './PublishedTextForm'
import { forkBoard } from './boardActions'
import { publishMessage, toMessage } from './messages'
import Msg from './Msg'
import { useNavigateWhileMounted } from './useNavigateWhileMounted'
import { useReturnFocus } from './useReturnFocus'
import { BTN, BTN_GHOST } from './ui'

const SAVE_DELAY = 1500
const RETRY_BASE = 2000
const RETRY_MAX = 30000

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// Per board id, shared by editor instances: the last save of a closing editor, which the next load waits for
// so it doesn't read a row that is about to change; and the editor that may still write the draft (none
// while a board is loading).
const closing = new Map()
const owner = new Map()

const localKey = (id) => `${DRAFT_PREFIX}${id}`
// toRow omits a pending placement's text, so compare the working snapshots as well.
const sameContent = (a, b) =>
  JSON.stringify([toRow(a), a.placements.map((p) => p.snapshot)]) ===
  JSON.stringify([toRow(b), b.placements.map((p) => p.snapshot)])

function readLocal(id) {
  try {
    const v = JSON.parse(localStorage.getItem(localKey(id)))
    return v?.draft && typeof v.dirty === 'boolean' ? v : null
  } catch {
    return null
  }
}

// Text the row cannot hold (a clue not yet in the bank): only the local copy keeps it.
const hasPendingText = (d) => d.placements.some((p) => p.clueId == null && (p.snapshot.clue || p.snapshot.answer))

// `base` is the `updated_at` of the saved row the draft was edited from.
function writeLocal(id, draft, dirty, base) {
  if (!canWriteDrafts()) return // signed out: the copies were deleted on purpose
  try {
    localStorage.setItem(localKey(id), JSON.stringify({ draft, dirty, base }))
  } catch {
    // storage blocked: the server copy is still the source of truth
  }
}

// Keyed on boardId so a different board remounts in the loading state.
export default function DraftEditorPage() {
  const { boardId } = useParams()
  return <Loader key={boardId} boardId={boardId} />
}

function Loader({ boardId }) {
  const a = useAuthorCopy()
  const [state, setState] = useState({ phase: 'loading' }) // loading | missing | error | ready
  const [loadKey, setLoadKey] = useState(0)

  useEffect(() => {
    let active = true
    owner.delete(boardId) // from here on, a closed editor's late clue-bank save is dropped, not raced
    Promise.resolve(closing.get(boardId))
      .then(() => Promise.all([supabase.from('boards').select('*').eq('id', boardId).single(), listAllForResolution()]))
      .then(([board, bank]) => {
        if (!active) return
        if (board.error?.code === 'PGRST116')
          setState({ phase: 'missing' }) // zero rows (RLS hides foreign drafts)
        else if (board.data && bank.data) setState({ phase: 'ready', row: board.data, bank: bank.data })
        else setState({ phase: 'error' })
      })
      .catch(() => active && setState({ phase: 'error' }))
    return () => {
      active = false
    }
  }, [boardId, loadKey])

  if (state.phase === 'loading') return <Loading />
  if (state.phase === 'missing') return <NotFound board />
  if (state.phase === 'error') return <LoadError title={a.editor.loadError} />
  return (
    <Editor
      key={`${boardId}:${loadKey}`}
      row={state.row}
      initialBank={state.bank}
      onReload={() => {
        setState({ phase: 'loading' })
        setLoadKey((k) => k + 1)
      }}
    />
  )
}

// Above the grid: the way back, edits found in this browser, and the save state or the conflict warning.
function DraftNotice(props) {
  const { readOnly, restorable, onRestore, onDiscard, status, detail, onReload, onOverwrite, overwriteFailed } = props
  const a = useAuthorCopy()
  const e = a.editor
  return (
    <>
      <Link to="/me/boards">{a.backToBoards}</Link>
      {!readOnly && restorable && (
        <div role="alert" className="au-banner">
          <span>{e.restorable}</span>
          <button type="button" onClick={onRestore} className={BTN}>
            {e.restore}
          </button>
          <button type="button" onClick={onDiscard} className={BTN_GHOST}>
            {e.discard}
          </button>
        </div>
      )}
      {!readOnly &&
        (status === 'conflict' ? (
          <div role="alert" className="au-banner au-banner--warn">
            <span>{e.conflict}</span>
            <button type="button" onClick={onReload} className={BTN}>
              {e.reload}
            </button>
            <button type="button" onClick={onOverwrite} className={BTN_GHOST}>
              {e.overwrite}
            </button>
            {overwriteFailed && <span className="au-error">{a.messages.rereadFailed}</span>}
          </div>
        ) : (
          <p role="status" className="au-savestate">
            {e.status[status]}
            {status === 'error' && detail && (
              <>
                : <Msg m={{ raw: detail }} />
              </>
            )}
          </p>
        ))}
    </>
  )
}

function Editor({ row, initialBank, onReload }) {
  const a = useAuthorCopy()
  const e = a.editor
  const id = row.id
  const readOnly = row.status !== 'draft'
  const { user } = useAuth()
  const navigate = useNavigateWhileMounted()
  const [forking, setForking] = useState(false)
  const canFork = row.status === 'published' && row.owner_id === user.id
  // The whole bank (archived too) resolves clueIds; `bank` grows as clues are committed here.
  const [bank, setBank] = useState(initialBank)
  const serverDraft = useMemo(() => fromRow(row, new Map(initialBank.map((c) => [c.id, c]))), [row, initialBank])

  // For ranking the picker only, so the editor doesn't wait for it and a failure is ignored. The owner
  // filter matters: row-level security also lets this user read other people's published boards.
  const [lastUsed, setLastUsed] = useState()
  useEffect(() => {
    if (readOnly) return
    let active = true
    supabase
      .from('boards')
      .select('id, placements, updated_at')
      .eq('owner_id', user.id)
      .neq('id', id)
      .then(({ data }) => {
        if (active && Array.isArray(data)) setLastUsed(lastUsedById(data))
      })
    return () => {
      active = false
    }
  }, [readOnly, user.id, id])

  // A local copy with unsaved edits that differs from the server's is offered, not applied. Until the author
  // answers, the editor is read-only: an edit would overwrite the copy.
  const [restorable, setRestorable] = useState(() => {
    if (readOnly) return null
    const local = readLocal(id)
    if (!local?.dirty) return null
    // A copy saved before boards had a description takes the server's.
    const copy = { ...local, draft: { description: serverDraft.description, ...local.draft } }
    return sameContent(copy.draft, serverDraft) ? null : copy
  })
  const [draft, setDraft] = useState(serverDraft)
  const [status, setStatus] = useState('saved') // saved | saving | retrying | error | conflict
  const [detail, setDetail] = useState('')
  const [message, setMessage] = useState(null)
  const [overwriteFailed, setOverwriteFailed] = useState(false)
  const [confirmingPublish, setConfirmingPublish] = useState(false)
  const publishButton = useReturnFocus(confirmingPublish)
  const [publishing, setPublishing] = useState(false)
  const [uploading, setUploading] = useState(false) // a picture on its way would miss the publish
  const [refreshing, setRefreshing] = useState('')

  // Owner of a published board: placements whose bank text no longer matches the frozen one.
  const stale = useMemo(() => {
    if (!canFork) return []
    const byId = new Map(bank.map((c) => [c.id, c]))
    return row.placements.flatMap((p, i) => {
      const entry = p.clueId ? byId.get(p.clueId) : null
      return entry && entry.clue !== p.snapshot?.clue
        ? [{ id: p.id, n: i + 1, from: p.snapshot?.clue ?? '', to: entry.clue }]
        : []
    })
  }, [canFork, row.placements, bank])

  const draftRef = useRef(draft)
  const loadedAt = useRef(row.updated_at)
  const timer = useRef(null)
  const inFlight = useRef(false)
  const failures = useRef(0)
  const halted = useRef(false) // conflict: no autosave until the author decides
  const dirty = useRef(false)
  const left = useRef(false) // the editor is closed: no more retries or debounce

  const saveRef = useRef(null) // lets save() reschedule itself
  const save = useCallback(async () => {
    clearTimeout(timer.current)
    if (inFlight.current || halted.current) return
    const sent = draftRef.current
    inFlight.current = true
    setStatus('saving')
    const reply = await supabase
      .from('boards')
      .update(toRow(sent))
      .eq('id', id)
      .eq('updated_at', loadedAt.current)
      .select('updated_at')
    const { data, error } = reply
    inFlight.current = false
    if (halted.current) return // an older local copy was restored meanwhile: the author decides what to save

    if (error) {
      // The server refused it (e.g. empty title): wait for the next edit. Anything else may pass later: keep retrying.
      if (isPermanentWrite(reply)) {
        failures.current = 0
        setDetail(error.message)
        setStatus('error')
      } else {
        failures.current += 1
        setStatus('retrying')
        if (left.current) return // the local copy is offered for restore on return
        timer.current = setTimeout(
          () => saveRef.current(),
          Math.min(RETRY_BASE * 2 ** (failures.current - 1), RETRY_MAX)
        )
      }
      return
    }
    if (!data?.length) {
      halted.current = true
      setStatus('conflict')
      return
    }
    failures.current = 0
    loadedAt.current = data[0].updated_at
    const edited = draftRef.current !== sent // while saving
    dirty.current = edited
    // Stays offered for restore while it holds anything the row doesn't, such as a clue not yet in the bank.
    writeLocal(id, draftRef.current, edited || hasPendingText(sent), loadedAt.current)
    setStatus(edited ? 'saving' : 'saved')
    if (edited && !left.current) timer.current = setTimeout(() => saveRef.current(), SAVE_DELAY)
  }, [id])
  useEffect(() => {
    saveRef.current = save
  }, [save])

  // As the editor closes: wait out a save in flight, then try once to send what is left.
  const sendRest = useCallback(async () => {
    while (inFlight.current) await sleep(50)
    if (dirty.current) await save()
  }, [save])

  const onChange = useCallback(
    (next) => {
      // A clue can finish saving to the bank after this editor closed; a newer editor of the board wins.
      if (owner.get(id) !== left) return
      draftRef.current = next
      dirty.current = true
      setDraft(next)
      writeLocal(id, next, true, loadedAt.current)
      if (halted.current) return
      setStatus((s) => (s === 'retrying' ? s : 'saving'))
      clearTimeout(timer.current)
      if (left.current) closing.set(id, sendRest())
      else timer.current = setTimeout(save, SAVE_DELAY)
    },
    [id, save, sendRest]
  )

  useEffect(() => {
    left.current = false
    owner.set(id, left)
    const online = () => {
      if (dirty.current && !halted.current && !inFlight.current) save()
    }
    window.addEventListener('online', online)
    return () => {
      left.current = true
      window.removeEventListener('online', online)
      clearTimeout(timer.current)
      closing.set(id, sendRest()) // don't drop an edit still waiting out the debounce
    }
  }, [id, save, sendRest])

  async function overwrite() {
    const { data, error } = await supabase.from('boards').select('updated_at').eq('id', id).single()
    setOverwriteFailed(!!error || !data)
    if (error || !data) return
    loadedAt.current = data.updated_at
    halted.current = false
    setMessage(null)
    save()
  }

  // Resolves true once nothing is left unsaved. Cancels the debounce, waits out an in-flight
  // save, and saves again if the draft changed meanwhile.
  async function flushSave() {
    for (let i = 0; i < 5; i++) {
      clearTimeout(timer.current)
      while (inFlight.current) await sleep(50)
      if (halted.current) return false
      if (!dirty.current) return true
      await save()
      if (failures.current) return false // leave the retry to its backoff
    }
    return !dirty.current && !halted.current
  }

  async function publish() {
    setPublishing(true)
    setMessage(null)
    if (!(await flushSave())) {
      setMessage({ key: 'flushFailed' })
      setConfirmingPublish(false)
      setPublishing(false)
      return
    }
    const { error } = await supabase.rpc('publish_board', { p_board_id: id })
    if (!error) {
      navigate(`/b/${id}`, { state: { published: true } })
      return
    }
    setConfirmingPublish(false)
    setPublishing(false)
    if (error.message.includes('only a draft can be published')) onReload()
    else setMessage(publishMessage(error))
  }

  function reload() {
    if (!window.confirm(a.editor.confirmReload)) return
    try {
      localStorage.removeItem(localKey(id))
    } catch {
      // nothing to clear
    }
    onReload()
  }

  function restore() {
    // Edits made on top of an older save would replace what was saved since: stop and let the author choose.
    if (restorable.base && restorable.base !== row.updated_at) {
      halted.current = true
      loadedAt.current = restorable.base
      setStatus('conflict')
    }
    onChange({ ...restorable.draft, id }) // a copy may carry an id typed before the field was fixed
    setRestorable(null)
  }

  const commitClue = useCallback(async (pair) => {
    const result = await findOrCreateClue(pair)
    if (result.data) setBank((b) => [result.data, ...b.filter((c) => c.id !== result.data.id)])
    return result
  }, [])

  const board = useMemo(() => toBoardRow(draft), [draft])
  // Every placement must be in the bank before publishing; Copy SQL only needs a valid board.
  const { errors } = useMemo(
    () => withClueRequirement(validateBoard(board, { requireClueId: !readOnly }), board),
    [board, readOnly]
  )
  const sqlErrors = errors.filter((e) => e.rule !== 'clue-uncommitted')
  const publishBlocked = errors.length > 0 || status !== 'saved' || publishing || uploading || restorable != null
  const sql = useMemo(() => boardToSql(draft), [draft])

  async function fork() {
    setForking(true)
    setMessage(null)
    const result = await forkBoard(id)
    if (result.error) {
      setMessage(result.error)
      setForking(false)
    } else navigate(`/author/${result.id}`)
  }

  async function refreshClue(placementId) {
    setRefreshing(placementId)
    setMessage(null)
    const { error } = await supabase.rpc('refresh_snapshot', { p_board_id: id, p_placement_id: placementId })
    if (error) {
      setMessage(toMessage(error))
      setRefreshing('')
    } else onReload()
  }

  async function copySql() {
    try {
      await navigator.clipboard.writeText(sql)
      setMessage({ key: 'sqlCopied' })
    } catch {
      setMessage({ key: 'copyBlocked' })
    }
  }

  return (
    <BoardEditor
      value={draft}
      onChange={onChange}
      readOnly={readOnly || restorable != null}
      fixedId
      textFields={canFork ? <PublishedTextForm row={row} onSaved={onReload} /> : undefined}
      bank={bank}
      lastUsed={lastUsed}
      onCommitClue={commitClue}
      onUploadImage={(file) => uploadImage(file, user.id)}
      onUploading={setUploading}
      requireClueId={!readOnly}
      notice={
        <DraftNotice
          readOnly={readOnly}
          restorable={restorable}
          onRestore={restore}
          onDiscard={() => setRestorable(null)}
          status={status}
          detail={detail}
          onReload={reload}
          onOverwrite={overwrite}
          overwriteFailed={overwriteFailed}
        />
      }
    >
      {readOnly ? (
        <div role="status" className="au-banner">
          <span>
            {row.status === 'published'
              ? e.publishedReadOnly(row.listed)
              : e.otherReadOnly(a.boards.status[row.status] ?? row.status)}
          </span>
          {canFork && (
            <button type="button" onClick={fork} disabled={forking} className={BTN}>
              {a.boards.fork}
            </button>
          )}
          {stale.map((s) => (
            <div key={s.id} className="au-stale">
              <span>
                {e.staleClue(s.n)} “<bdi>{s.from}</bdi>” {e.staleDiffers} (“<bdi>{s.to}</bdi>”).
              </span>
              <button type="button" onClick={() => refreshClue(s.id)} disabled={!!refreshing} className={BTN_GHOST}>
                {e.refresh}
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="au-bar">
          {confirmingPublish ? (
            <>
              <span>{e.publishWarning}</span>
              <button
                type="button"
                onClick={publish}
                disabled={publishing || uploading || errors.length > 0}
                className={BTN}
              >
                {publishing ? e.publishing : e.publish}
              </button>
              <button
                type="button"
                // eslint-disable-next-line jsx-a11y/no-autofocus -- the confirmation opens on a user click; focus the safe choice
                autoFocus
                onClick={() => setConfirmingPublish(false)}
                disabled={publishing}
                className={BTN_GHOST}
              >
                {a.cancel}
              </button>
              {errors.length > 0 && <span>{e.fixErrors(errors.length)}</span>}
            </>
          ) : (
            <>
              <button
                type="button"
                ref={publishButton}
                onClick={() => setConfirmingPublish(true)}
                disabled={publishBlocked}
                className={BTN}
              >
                {e.publish}
              </button>
              {errors.length > 0 && <span>{e.fixErrors(errors.length)}</span>}
              {errors.length === 0 && status !== 'saved' && <span>{e.waitingSave}</span>}
            </>
          )}
        </div>
      )}
      <div className="au-bar">
        <button type="button" onClick={copySql} disabled={sqlErrors.length > 0} className={BTN_GHOST}>
          {e.copySql}
        </button>
      </div>
      {message && (
        <p role="status">
          <Msg m={message} />
        </p>
      )}
      <label className="au-field">
        {e.sql}
        <textarea readOnly value={sql} dir="ltr" rows={14} className="au-input au-sql" />
      </label>
    </BoardEditor>
  )
}
