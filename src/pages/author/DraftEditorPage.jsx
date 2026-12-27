// Route /author/:boardId: loads a board the signed-in author owns, edits it in
// <BoardEditor> and autosaves it. A non-draft row opens read-only. Saves are
// debounced and guarded by `updated_at` (optimistic concurrency, design §4.5): zero
// rows updated means the row changed elsewhere, so autosave stops until the author
// reloads or overwrites. Every change is also mirrored to localStorage
// (`author:draft:${id}`) as a safety net for failed saves and closed tabs. Arriving from an import (router state
// `imported`), the browser copy is applied without asking and a notice says what was left out.

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { isPermanentWrite } from '../../supabaseErrors.js'
import { supabase } from '../../supabaseClient'
import { useAuth } from '../../auth/useAuth'
import { fromRow, sameValue, toRow } from '../../boardDrafts'
import { listAllForResolution } from '../../clueBank'
import { imageUrl, uploadImage } from '../../boardImages'
import { toIpuz } from '../../ipuz'
import { hasVisibleText, lastUsedById } from '../../clueBankRules'
import { validateBoard } from '../../validateBoard'
import { withClueRequirement, withMissingPictures, withoutEditing } from './requireClue'
import { useMissingPictures } from './useMissingPictures'
import { toBoardRow } from '../../boardSql'
import { conflictKey, hasPendingText, localKey, writeLocal } from '../../localDrafts'
import { LoadError, Loading, NotFound } from '../Message'
import { useAuthorCopy } from './authorCopy'
import { DocumentTitle } from '../../useDocumentTitle'
import BoardEditor from './BoardEditor'
import PublishedTextForm from './PublishedTextForm'
import SaveProblemBar from './SaveProblemBar'
import { forkBoard } from './boardActions'
import { downloadText, ipuzFileName } from './downloadText'
import { publishMessage, saveRejectedDetail, toMessage } from './messages'
import Msg from './Msg'
import { useNavigateWhileMounted } from './useNavigateWhileMounted'
import { pendingUpload } from './usePictureUpload'
import { useReturnFocus } from './useReturnFocus'
import { useSaveProblem } from './useSaveProblem'
import { useSessionClues } from './useSessionClues'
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

// toRow omits a pending placement's text, so compare the working snapshots as well.
const sameContent = (a, b) =>
  sameValue([toRow(a), a.placements.map((p) => p.snapshot)], [toRow(b), b.placements.map((p) => p.snapshot)])

function readKey(key) {
  try {
    const v = JSON.parse(localStorage.getItem(key))
    return v?.draft && typeof v.dirty === 'boolean' ? v : null
  } catch {
    return null
  }
}

// A conflicted tab's copy comes first: it holds edits the shared copy never saw.
function readLocal(id) {
  const held = readKey(conflictKey(id))
  return held?.dirty ? held : readKey(localKey(id))
}

function removeConflictCopy(id) {
  try {
    localStorage.removeItem(conflictKey(id))
  } catch {
    // nothing to clear
  }
}

// Zero rows from a guarded save: the row as it is now. `data` is null without an `error` when the board is gone.
async function reread(id) {
  try {
    return await supabase.from('boards').select('*').eq('id', id).maybeSingle()
  } catch (error) {
    return { data: null, error }
  }
}

// True when the row already holds everything a save would write.
const holds = (row, draft) => Object.entries(toRow(draft)).every(([column, value]) => sameValue(row[column], value))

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
    // Arriving while a picture is still uploading for the board, the load waits for it to be placed. A reload
    // doesn't: the author gave up the local edits.
    Promise.resolve(loadKey === 0 ? pendingUpload(boardId) : undefined)
      .then(() => {
        if (!active) return
        owner.delete(boardId) // from here on, a closed editor's late clue-bank save is dropped, not raced
        return closing.get(boardId)
      })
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

  if (state.phase === 'loading') {
    return (
      <>
        <DocumentTitle name={a.editor.heading} />
        <Loading />
        {loadKey === 0 && pendingUpload(boardId) && (
          // The upload may hang, so the wait can be given up, and the picture with it.
          <>
            <p role="status">{a.editor.uploading}</p>
            <button type="button" onClick={() => setLoadKey(1)} className={BTN_GHOST}>
              {a.editor.skipUpload}
            </button>
          </>
        )}
      </>
    )
  }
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

// A banner that takes focus when it appears, so that it is read out and in view; role="alert" would announce it twice.
function FocusedNotice({ className, text, children }) {
  const group = useRef(null)
  const textId = useId()
  useEffect(() => group.current.focus(), [])
  return (
    <div ref={group} role="group" aria-labelledby={textId} tabIndex={-1} className={className}>
      <span id={textId}>{text}</span>
      {children}
    </div>
  )
}

// What an import left out.
function ImportNotice({ pictures, textKept, onDismiss }) {
  const e = useAuthorCopy().editor
  return (
    <FocusedNotice
      className="au-banner au-banner--warn"
      text={
        <>
          {pictures.length > 0 && e.importedPictures(pictures)} {!textKept && e.importTextLost}
        </>
      }
    >
      <button type="button" onClick={onDismiss} className={BTN_GHOST}>
        {e.dismiss}
      </button>
    </FocusedNotice>
  )
}

// Offers the edits found in this browser. A reload keeps the scroll position, which can leave it above the screen.
function RestoreNotice({ onRestore, onDiscard }) {
  const e = useAuthorCopy().editor
  return (
    <FocusedNotice className="au-banner" text={e.restorable}>
      <button type="button" onClick={onRestore} className={BTN}>
        {e.restore}
      </button>
      <button type="button" onClick={onDiscard} className={BTN_GHOST}>
        {e.discard}
      </button>
    </FocusedNotice>
  )
}

// Above the grid: the way back, edits found in this browser, and the save state or the conflict warning.
function DraftNotice(props) {
  const { readOnly, restorable, onRestore, onDiscard, status, noCopy, detail, onReload, onOverwrite, overwriteFailed } =
    props
  const { imported, onDismissImported, sessionRejected, problem } = props
  const [warning, setWarning] = useState(null) // the save state or the warning, whichever is shown
  const { signIn } = useAuth()
  const a = useAuthorCopy()
  const e = a.editor
  const back = useRef(null)

  function dismissImported() {
    back.current.focus() // the button goes with the notice
    onDismissImported()
  }
  return (
    <>
      <Link ref={back} to="/me/boards">
        {a.backToBoards}
      </Link>
      {imported && <ImportNotice {...imported} onDismiss={dismissImported} />}
      {!readOnly && restorable && <RestoreNotice onRestore={onRestore} onDiscard={onDiscard} />}
      {/* No save state while the offer stands: it would describe the row, not the edits that were found. */}
      {!readOnly &&
        !restorable &&
        (status === 'deleted' ? (
          <div ref={setWarning} tabIndex={-1} role="alert" className="au-banner au-banner--warn">
            <span>{e.deleted}</span>
          </div>
        ) : status === 'conflict' ? (
          <div ref={setWarning} tabIndex={-1} role="alert" className="au-banner au-banner--warn">
            <span>{e.conflict}</span>
            {noCopy && <span>{e.noLocalCopy}</span>}
            <button type="button" onClick={onReload} className={BTN}>
              {e.reload}
            </button>
            <button type="button" onClick={onOverwrite} className={BTN_GHOST}>
              {e.overwrite}
            </button>
            {overwriteFailed && <span className="au-error">{a.messages.rereadFailed}</span>}
          </div>
        ) : sessionRejected && (status === 'saving' || status === 'retrying') ? (
          // Signing in redirects and comes back here, where the browser copy is offered. Never sign out first:
          // that deletes the copy (ADR 0034).
          <div ref={setWarning} tabIndex={-1} role="alert" className="au-banner au-banner--warn">
            <span>{e.sessionRejected}</span>
            {noCopy && <span>{e.noLocalCopy}</span>}
            <button type="button" onClick={signIn} className={BTN}>
              {a.signIn.button}
            </button>
          </div>
        ) : (
          <p ref={setWarning} tabIndex={-1} role="status" className="au-savestate">
            {e.status[status]}
            {status === 'error' && detail && (
              <>
                : <Msg m={detail} />
              </>
            )}
            {noCopy && status !== 'saved' && <> {e.noLocalCopy}</>}
          </p>
        ))}
      {!readOnly && problem && <SaveProblemBar problem={problem} warning={warning} />}
    </>
  )
}

// Saves what is on screen as a file, saved or not. `restoring`: a restore is offered, so the screen does not show
// the edits that were found. `uploading`: the file would lack the picture.
function ExportFile({ draft, restoring, uploading }) {
  const e = useAuthorCopy().editor
  const blocked = restoring || uploading

  // aria-disabled rather than disabled, so that keyboard users can reach the reason.
  function exportFile() {
    if (blocked) return
    const file = JSON.stringify(toIpuz(draft, { imageUrl }), null, 2)
    // Not a registered type: a JSON one invites a phone to preview the file or to change its extension.
    downloadText(ipuzFileName(draft.title), file, 'application/octet-stream')
  }

  return (
    <div role="group" aria-labelledby="au-file-heading">
      <h2 id="au-file-heading" className="lp-h3">
        {e.fileHeading}
      </h2>
      <div className="au-bar">
        <button
          type="button"
          onClick={exportFile}
          aria-disabled={blocked}
          aria-describedby={restoring ? 'au-export-blocked' : uploading ? 'au-upload-status' : undefined}
          className={BTN_GHOST}
        >
          {e.exportFile}
        </button>
        {restoring && <span id="au-export-blocked">{e.exportBlocked}</span>}
      </div>
      <p className="au-hint">{e.exportHelp}</p>
    </div>
  )
}

// Why Publish is disabled, the first reason that applies.
function PublishHint({ errors, unsaved = false, pending }) {
  const e = useAuthorCopy().editor
  if (errors > 0) return <span>{e.fixErrors(errors)}</span>
  if (unsaved) return <span>{e.waitingSave}</span>
  return pending > 0 && <span>{e.savedOnLeave}</span>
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
  const serverDraft = useMemo(() => fromRow(row, new Map(initialBank.map((c) => [c.id, c]))), [row, initialBank])

  // What the import that led here left behind, read once: a refresh or a reload must not repeat it.
  const location = useLocation()
  const [imported] = useState(() => location.state?.imported)
  useEffect(() => {
    if (imported) navigate(location.pathname, { replace: true, state: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only: clear the router state once
  }, [])
  const [notice, setNotice] = useState(() =>
    imported && (imported.pictures.length > 0 || imported.textKept === false) ? imported : null
  )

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
  const [found] = useState(() => {
    if (readOnly) return null
    const local = readLocal(id)
    if (!local?.dirty) return null
    // A copy saved before boards had a description takes the server's.
    const copy = { ...local, draft: { description: serverDraft.description, ...local.draft } }
    return sameContent(copy.draft, serverDraft) ? null : copy
  })
  // The exception: the copy an import just wrote, holding the text the row cannot, is applied. Nothing needs saving.
  const arrived = imported && found && found.base === row.updated_at
  const [restorable, setRestorable] = useState(arrived ? null : found)
  const [draft, setDraft] = useState(arrived ? { ...found.draft, id } : serverDraft)
  const draftRef = useRef(draft)
  const left = useRef(false) // the editor is closed: no more retries or debounce
  const { bank, commitClue, dropClue, reviveClues } = useSessionClues(initialBank, draftRef, left)
  const [status, setStatus] = useState('saved') // saved | saving | retrying | error | conflict
  const [detail, setDetail] = useState(null) // a message descriptor (messages.js), shown after "Save rejected"
  const [message, setMessage] = useState(null)
  const [overwriteFailed, setOverwriteFailed] = useState(false)
  const [noCopy, setNoCopy] = useState(false) // the last attempt to keep a browser copy failed
  // A save was answered 401 and none has been accepted since. Kept apart from `status`, so the warning stays put across retries.
  const [sessionRejected, setSessionRejected] = useState(false)
  const [problem, saveAccepted] = useSaveProblem(status, sessionRejected)
  const [confirmingPublish, setConfirmingPublish] = useState(false)
  const publishButton = useReturnFocus(confirmingPublish)
  const [publishing, setPublishing] = useState(false)
  const [uploading, setUploading] = useState(false) // a picture on its way would miss the publish
  const [refreshing, setRefreshing] = useState('')
  const [pending, setPending] = useState([]) // clues still being edited or saved: the bank doesn't have them yet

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

  const loadedAt = useRef(row.updated_at)
  const timer = useRef(null)
  const inFlight = useRef(false)
  const failures = useRef(0)
  const halted = useRef(false) // conflict: no autosave until the author decides
  const dirty = useRef(false)
  const gone = useRef(false) // the board was deleted elsewhere: nothing can be saved or kept

  // Mirrors the draft to the browser copy; a tab in conflict writes to its own copy.
  const keep = useCallback(
    (next, isDirty, base) => {
      if (gone.current) return
      setNoCopy(!writeLocal(id, next, isDirty, base, halted.current))
    },
    [id]
  )

  const markGone = useCallback(() => {
    gone.current = true
    halted.current = true
    clearTimeout(timer.current)
    setNoCopy(false)
    setStatus('deleted')
  }, [])

  const saveRef = useRef(null) // lets save() reschedule itself
  const save = useCallback(async () => {
    clearTimeout(timer.current)
    if (inFlight.current || halted.current) return
    const sent = draftRef.current
    // Not sent: the database would refuse it with a message the author can't read. The next edit saves again.
    if (!hasVisibleText(sent.title)) {
      setDetail({ key: 'titleRequired' })
      setStatus('error')
      return
    }
    inFlight.current = true
    setStatus('saving')
    const reply = await supabase
      .from('boards')
      .update(toRow(sent))
      .eq('id', id)
      .eq('updated_at', loadedAt.current)
      .select('updated_at')
    const { data, error } = reply
    const now = !error && !data?.length ? await reread(id) : null
    inFlight.current = false
    // A save whose reply was lost with the page can land after the next load read the row: zero rows, yet nothing
    // to overwrite.
    const saved = data?.[0] ?? (now?.data && holds(now.data, sent) ? now.data : null)
    // A network or server failure says nothing about the session: only an accepted save clears the warning.
    if (reply.status === 401) setSessionRejected(true)
    else if (!error) setSessionRejected(false)
    if (halted.current) return // an older local copy was restored meanwhile: the author decides what to save

    if (error) {
      // The server refused it (e.g. empty title): wait for the next edit. Anything else may pass later: keep retrying.
      if (isPermanentWrite(reply)) {
        failures.current = 0
        setDetail(saveRejectedDetail(error))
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
    if (!saved) {
      halted.current = true
      keep(draftRef.current, true, loadedAt.current)
      if (!now.data && !now.error) markGone()
      else setStatus('conflict')
      return
    }
    failures.current = 0
    saveAccepted()
    loadedAt.current = saved.updated_at
    const edited = draftRef.current !== sent // while saving
    dirty.current = edited
    // Stays offered for restore while it holds anything the row doesn't, such as a clue not yet in the bank.
    keep(draftRef.current, edited || hasPendingText(sent), loadedAt.current)
    setStatus(edited ? 'saving' : 'saved')
    if (edited && !left.current) timer.current = setTimeout(() => saveRef.current(), SAVE_DELAY)
  }, [id, keep, markGone, saveAccepted])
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
      if (owner.get(id) !== left) return false
      draftRef.current = next
      reviveClues(next.placements)
      dirty.current = true
      setDraft(next)
      keep(next, true, loadedAt.current)
      if (halted.current) return
      setStatus((s) => (s === 'retrying' ? s : 'saving'))
      clearTimeout(timer.current)
      if (left.current) closing.set(id, sendRest())
      else timer.current = setTimeout(save, SAVE_DELAY)
    },
    [id, keep, save, sendRest, reviveClues]
  )

  useEffect(() => {
    left.current = false
    owner.set(id, left)
    const online = () => {
      if (dirty.current && !halted.current && !inFlight.current) save()
    }
    window.addEventListener('online', online)
    // A page unload skips the flush below, and iOS Safari shows no leave warning: send as the page is hidden.
    // Best effort: the browser copy stays the safety net.
    const hidden = () => {
      // sendRest, not save: with a save in flight, the newer edits go as soon as it returns.
      if (document.visibilityState === 'hidden') sendRest()
    }
    document.addEventListener('visibilitychange', hidden)
    return () => {
      left.current = true
      window.removeEventListener('online', online)
      document.removeEventListener('visibilitychange', hidden)
      clearTimeout(timer.current)
      closing.set(id, sendRest()) // don't drop an edit still waiting out the debounce
    }
  }, [id, save, sendRest])

  async function overwrite() {
    const { data, error } = await supabase.from('boards').select('updated_at').eq('id', id).maybeSingle()
    if (!error && !data) {
      markGone() // deleted after the warning appeared
      return
    }
    setOverwriteFailed(!!error)
    if (error) return
    loadedAt.current = data.updated_at
    halted.current = false
    // Until this save lands the edits stay in the shared copy; the conflict copy is no longer needed.
    keep(draftRef.current, true, loadedAt.current)
    removeConflictCopy(id)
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
    removeConflictCopy(id)
    onReload()
  }

  function discard() {
    removeConflictCopy(id)
    setRestorable(null)
  }

  // Leaving now would leave edits out of the row: not saved yet, or text it cannot hold.
  const unsaved = !readOnly && (status !== 'saved' || hasPendingText(draft))
  useEffect(() => {
    if (!unsaved) return
    const warn = (ev) => ev.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsaved])

  function restore() {
    // Edits made on top of an older save would replace what was saved since: stop and let the author choose.
    // Not when the row already holds them: the reply to a save can be lost with the page.
    const olderBase = restorable.base && restorable.base !== row.updated_at
    if (olderBase && !sameValue(toRow(restorable.draft), toRow(serverDraft))) {
      halted.current = true
      loadedAt.current = restorable.base
      setStatus('conflict')
    }
    if (!halted.current) removeConflictCopy(id)
    onChange({ ...restorable.draft, id }) // a copy may carry an id typed before the field was fixed
    setRestorable(null)
  }

  const board = useMemo(() => toBoardRow(draft), [draft])
  // Every placement must be in the bank before publishing.
  const { missing, checking } = useMissingPictures(draft.placements)
  const { errors } = useMemo(() => {
    const result = withClueRequirement(validateBoard(board, { requireClueId: !readOnly }), board)
    return withoutEditing(withMissingPictures(result, board, missing), pending)
  }, [board, readOnly, missing, pending])
  const unfinished = errors.length > 0 || pending.length > 0
  const publishBlocked = unfinished || status !== 'saved' || publishing || uploading || checking || restorable != null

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
      onDropClue={dropClue}
      onUploadImage={(file) => uploadImage(file, user.id)}
      onUploading={setUploading}
      onPending={setPending}
      missingPictures={missing}
      requireClueId={!readOnly}
      notice={
        <DraftNotice
          readOnly={readOnly}
          restorable={restorable}
          onRestore={restore}
          onDiscard={discard}
          status={status}
          problem={problem}
          noCopy={noCopy}
          detail={detail}
          onReload={reload}
          onOverwrite={overwrite}
          overwriteFailed={overwriteFailed}
          sessionRejected={sessionRejected}
          imported={notice}
          onDismissImported={() => setNotice(null)}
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
                disabled={publishing || uploading || checking || unfinished}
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
              <PublishHint errors={errors.length} pending={pending.length} />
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
              <PublishHint errors={errors.length} unsaved={status !== 'saved'} pending={pending.length} />
            </>
          )}
        </div>
      )}
      {message && (
        <p role="status">
          <Msg m={message} />
        </p>
      )}
      {row.owner_id === user.id && <ExportFile draft={draft} restoring={restorable != null} uploading={uploading} />}
    </BoardEditor>
  )
}
