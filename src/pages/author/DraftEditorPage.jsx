// Route /author/:boardId: loads a board the signed-in author owns, edits it in
// <BoardEditor> and autosaves it (draftAutosave.js). A non-draft row opens read-only. Arriving from an import (router state
// `imported`), the browser copy is applied without asking and a notice says what was left out.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { supabase } from '../../supabaseClient'
import { useAuth } from '../../auth/useAuth'
import { fromRow } from '../../boardDrafts'
import { listAllForResolution } from '../../clueBank'
import { uploadImage } from '../../boardImages'
import { lastUsedById } from '../../clueBankRules'
import { validateBoard } from '../../validateBoard'
import { withClueRequirement, withMissingPictures, withoutEditing } from './requireClue'
import { useMissingPictures } from './useMissingPictures'
import { toBoardRow } from '../../boardSql'
import { localKey, removeConflictCopy } from '../../localDrafts'
import { LoadError, Loading, NotFound } from '../Message'
import { useAuthorCopy } from './authorCopy'
import { DocumentTitle } from '../../useDocumentTitle'
import BoardEditor from './BoardEditor'
import PublishedTextForm from './PublishedTextForm'
import { forkBoard } from './boardActions'
import DraftNotice from './DraftNotice'
import ExportFile from './ExportFile'
import PublishBar from './PublishBar'
import PublishedBanner from './PublishedBanner'
import { publishMessage, toMessage } from './messages'
import Msg from './Msg'
import { releaseBoard } from './draftAutosave'
import { useDraftAutosave } from './useDraftAutosave'
import { useDraftRestore } from './useDraftRestore'
import { useNavigateWhileMounted } from './useNavigateWhileMounted'
import { pendingUpload } from './usePictureUpload'
import { useReturnFocus } from './useReturnFocus'
import { useSessionClues } from './useSessionClues'
import { BTN_GHOST } from './ui'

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
        return releaseBoard(boardId)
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

function Editor({ row, initialBank, onReload }) {
  const a = useAuthorCopy()
  const id = row.id
  const readOnly = row.status !== 'draft'
  const { user } = useAuth()
  const navigate = useNavigateWhileMounted()
  const [forking, setForking] = useState(false)
  const canFork = row.status === 'published' && row.owner_id === user.id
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

  const {
    notice,
    dismissNotice,
    restorable,
    initialDraft,
    discard,
    restore: restoreCopy,
  } = useDraftRestore({ row, serverDraft, readOnly })
  const { draft, status, detail, noCopy, sessionRejected, overwriteFailed, problem, autosave } = useDraftAutosave(
    row,
    initialDraft
  )
  const { bank, commitClue, dropClue, reviveClues } = useSessionClues(initialBank, autosave.draftRef, autosave.closed)
  const [message, setMessage] = useState(null)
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

  const onChange = useCallback((next) => autosave.change(next, reviveClues), [autosave, reviveClues])

  async function overwrite() {
    if (await autosave.overwrite()) setMessage(null)
  }

  async function publish() {
    setPublishing(true)
    setMessage(null)
    if (!(await autosave.flush())) {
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

  const restore = () => restoreCopy({ halted: autosave.halted, holdAt: autosave.holdAt, change: onChange })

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
          onDismissImported={dismissNotice}
        />
      }
    >
      {readOnly ? (
        <PublishedBanner
          row={row}
          canFork={canFork}
          forking={forking}
          onFork={fork}
          stale={stale}
          refreshing={refreshing}
          onRefresh={refreshClue}
        />
      ) : (
        <PublishBar
          confirming={confirmingPublish}
          onConfirming={setConfirmingPublish}
          onPublish={publish}
          publishing={publishing}
          confirmDisabled={publishing || uploading || checking || unfinished}
          blocked={publishBlocked}
          buttonRef={publishButton}
          errors={errors.length}
          unsaved={status !== 'saved'}
          pending={pending.length}
        />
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
