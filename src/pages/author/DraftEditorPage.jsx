// @ts-check
// Route /author/:boardId: edits a board the signed-in author owns and autosaves it (draftAutosave.js). A non-draft row
// opens read-only. After an import (router state `imported`), the browser copy is applied without asking and a notice
// says what was left out.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { supabase } from '../../supabaseClient'
import { useAuth } from '../../auth/useAuth'
import { fromRow } from '../../boardDrafts'
import { listAllForResolution, listRemovedClues } from '../../clueBank'
import { uploadImage } from '../../boardImages'
import { lastUsedById } from '../../clueBankRules'
import { localKey, removeConflictCopy } from '../../localDrafts'
import { LoadError, Loading, NotFound } from '../Message'
import { useAuthorCopy } from './authorCopy'
import { DocumentTitle } from '../../useDocumentTitle'
import BoardEditor from './BoardEditor'
import PublishedTextForm from './PublishedTextForm'
import DraftNotice from './DraftNotice'
import ExportFile from './ExportFile'
import PublishBar from './PublishBar'
import PublishedBanner from './PublishedBanner'
import Msg from './Msg'
import { releaseBoard } from './draftAutosave'
import { publishGate, staleClues } from './draftState'
import { useDraftAutosave } from './useDraftAutosave'
import { useDraftRestore } from './useDraftRestore'
import { pendingUpload } from './usePictureUpload'
import { usePublish } from './usePublish'
import { usePublishChecks } from './usePublishChecks'
import { usePublishedActions } from './usePublishedActions'
import { useSessionClues } from './useSessionClues'
import { BTN_GHOST } from './ui'

/** @import { User } from '@supabase/supabase-js' */
/** @import { BoardsRow, ClueBankRow } from '../../dbTypes.js' */
/** @import { Draft, Placement } from '../../types.js' */
/** @import { Message } from './Msg' */

/**
 * @typedef {Map<string, string | null>} Removed clueId -> the answer of a deleted entry, null if unknown
 */

/**
 * @typedef {{ phase: 'loading' } | { phase: 'missing' } | { phase: 'error' }
 *   | { phase: 'ready', row: BoardsRow, bank: ClueBankRow[],
 *       removed: Removed }} LoadState
 */

// The draft's picture links that the bank lacks, which a moderator's take-down leaves, each with the answer it kept (null if
// there is none or it could not be read). Asked only when there is such a link.
/**
 * @param {BoardsRow} row
 * @param {ClueBankRow[]} bank
 * @returns {Promise<Removed>}
 */
async function removedFrom(row, bank) {
  const known = new Set(bank.map((c) => c.id))
  const ids = (row.placements ?? []).flatMap((p) =>
    !p.snapshot && p.pictureAt && p.clueId != null && !known.has(p.clueId) ? [p.clueId] : []
  )
  const removed = /** @type {Removed} */ (new Map(ids.map((id) => [id, null])))
  if (!ids.length) return removed
  try {
    const { data, error } = await listRemovedClues(ids)
    if (error) console.error('reading the removed clues failed', error)
    for (const { id, answer } of data ?? []) removed.set(id, answer)
  } catch (error) {
    console.error('reading the removed clues failed', error)
  }
  return removed
}

// Keyed on boardId so a different board remounts in the loading state.
export default function DraftEditorPage() {
  const { boardId } = /** @type {{ boardId: string }} */ (useParams())
  return <Loader key={boardId} boardId={boardId} />
}

/** @param {{ boardId: string }} props */
function Loader({ boardId }) {
  const a = useAuthorCopy()
  const [state, setState] = useState(/** @type {LoadState} */ ({ phase: 'loading' }))
  const [loadKey, setLoadKey] = useState(0)
  // What the reloaded editor says about why it was reloaded.
  const [reloadMessage, setReloadMessage] = useState(/** @type {Message | null} */ (null))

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
      .then(async ([board, bank]) => {
        const removed = board.data && bank.data ? await removedFrom(board.data, bank.data) : new Map()
        if (!active) return
        if (board.error?.code === 'PGRST116')
          setState({ phase: 'missing' }) // zero rows (RLS hides foreign drafts)
        else if (board.data && bank.data) setState({ phase: 'ready', row: board.data, bank: bank.data, removed })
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
      removed={state.removed}
      initialMessage={reloadMessage}
      onReload={(message) => {
        setReloadMessage(message ?? null)
        setState({ phase: 'loading' })
        setLoadKey((k) => k + 1)
      }}
    />
  )
}

// The page's message line. A reloaded page opens at the top, far above the line that says why it was reloaded.
/** @param {Message | null} initialMessage */
function useMessageLine(initialMessage) {
  const [message, setMessage] = useState(initialMessage)
  const messageRef = useRef(/** @type {HTMLParagraphElement | null} */ (null))
  useEffect(() => {
    if (initialMessage) messageRef.current?.scrollIntoView({ block: 'center' })
  }, [initialMessage])
  return { message, setMessage, messageRef }
}

/**
 * @param {{ row: BoardsRow, initialBank: ClueBankRow[], removed: Removed, initialMessage: Message | null,
 *   onReload: (message?: Message) => void }} props
 */
function Editor({ row, initialBank, removed, initialMessage, onReload }) {
  const a = useAuthorCopy()
  const id = row.id
  const readOnly = row.status !== 'draft'
  // RequireAuth (AuthorRoutes) renders this page only for a signed-in user.
  const { user } = /** @type {{ user: User }} */ (useAuth())
  const canFork = row.status === 'published' && row.owner_id === user.id
  const serverDraft = useMemo(
    () => fromRow(row, new Map(initialBank.map((c) => [c.id, c])), removed),
    [row, initialBank, removed]
  )

  // For ranking the picker only, so the editor doesn't wait for it and a failure is ignored. The owner
  // filter matters: row-level security also lets this user read other people's published boards.
  /** @type {ReturnType<typeof useState<Map<string, string>>>} */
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
  const { message, setMessage, messageRef } = useMessageLine(initialMessage)
  const { confirming, setConfirming, publishing, publish, buttonRef } = usePublish({
    id,
    flush: autosave.flush,
    onReload,
    setMessage,
  })
  const { forking, fork, refreshing, refreshClue } = usePublishedActions({ id, onReload, setMessage })
  const [uploading, setUploading] = useState(false) // a picture on its way would miss the publish
  // Clues still being edited or saved: the bank doesn't have them yet.
  const [pending, setPending] = useState(/** @type {string[]} */ ([]))

  // Owner of a published board: clues the bank has changed since.
  const stale = useMemo(
    // publish_board gave every placement of a published row its id.
    () => (canFork ? staleClues(/** @type {(Placement & { id: string })[]} */ (row.placements), bank) : []),
    [canFork, row.placements, bank]
  )

  const onChange = useCallback(
    (/** @type {Draft} */ next) => autosave.change(next, reviveClues),
    [autosave, reviveClues]
  )

  async function overwrite() {
    if (await autosave.overwrite()) setMessage(null)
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

  const { errors, missing, checking } = usePublishChecks({ draft, readOnly, pending, removedClues: removed })
  const { confirmDisabled, blocked } = publishGate({
    errors: errors.length,
    pending: pending.length,
    status,
    publishing,
    uploading,
    checking,
    restoring: restorable != null,
  })

  return (
    <BoardEditor
      value={draft}
      onChange={onChange}
      readOnly={readOnly || restorable != null || publishing}
      fixedId
      textFields={canFork ? <PublishedTextForm row={row} onSaved={onReload} /> : undefined}
      bank={bank}
      lastUsed={lastUsed}
      onCommitClue={commitClue}
      onDropClue={dropClue}
      onUploadImage={(/** @type {File} */ file) => uploadImage(file, user.id)}
      onUploading={setUploading}
      onPending={setPending}
      missingPictures={missing}
      removedClues={removed}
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
          confirming={confirming}
          onConfirming={setConfirming}
          onPublish={publish}
          publishing={publishing}
          confirmDisabled={confirmDisabled}
          blocked={blocked}
          buttonRef={buttonRef}
          errors={errors.length}
          unsaved={status !== 'saved'}
          pending={pending.length}
        />
      )}
      {message && (
        <p ref={messageRef} role="status">
          <Msg m={message} />
        </p>
      )}
      {row.owner_id === user.id && <ExportFile draft={draft} restoring={restorable != null} uploading={uploading} />}
    </BoardEditor>
  )
}
