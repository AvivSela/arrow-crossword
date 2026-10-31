// Route /author/:boardId: loads a board the signed-in author owns, edits it in
// <BoardEditor> and autosaves it. A non-draft row opens read-only. Saves are
// debounced and guarded by `updated_at` (optimistic concurrency, design §4.5): zero
// rows updated means the row changed elsewhere, so autosave stops until the author
// reloads or overwrites. Every change is also mirrored to localStorage
// (`author:draft:${id}`) as a safety net for failed saves and closed tabs.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../../supabaseClient'
import { useAuth } from '../../auth/useAuth'
import { fromRow, toRow } from '../../boardDrafts'
import { findOrCreateClue, listAllForResolution } from '../../clueBank'
import { validateBoard } from '../../validateBoard'
import { boardToSql, toBoardRow } from '../../boardSql'
import { Message, NotFound } from '../Message'
import BoardEditor from './BoardEditor'
import { forkBoard } from './boardActions'

const SAVE_DELAY = 1500
const RETRY_BASE = 2000
const RETRY_MAX = 30000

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

const localKey = (id) => `author:draft:${id}`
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

function writeLocal(id, draft, dirty) {
  try {
    localStorage.setItem(localKey(id), JSON.stringify({ draft, dirty }))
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
  const [state, setState] = useState({ phase: 'loading' }) // loading | missing | error | ready
  const [loadKey, setLoadKey] = useState(0)

  useEffect(() => {
    let active = true
    Promise.all([supabase.from('boards').select('*').eq('id', boardId).single(), listAllForResolution()])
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

  if (state.phase === 'loading') return <Message>Loading…</Message>
  if (state.phase === 'missing')
    return <NotFound message="Board not found." action={{ to: '/author', label: 'My boards' }} />
  if (state.phase === 'error') return <Message retry>Couldn't load the board.</Message>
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

const STATUS_TEXT = {
  saved: 'Saved',
  saving: 'Saving…',
  retrying: 'Offline: retrying…',
  error: 'Save rejected',
}

function Editor({ row, initialBank, onReload }) {
  const id = row.id
  const readOnly = row.status !== 'draft'
  const { user } = useAuth()
  const navigate = useNavigate()
  const [forking, setForking] = useState(false)
  const canFork = row.status === 'published' && row.owner_id === user.id
  // The whole bank (archived too) resolves clueIds; `bank` grows as clues are committed here.
  const [bank, setBank] = useState(initialBank)
  const serverDraft = useMemo(() => fromRow(row, new Map(initialBank.map((c) => [c.id, c]))), [row, initialBank])

  // A local copy with unsaved edits that differs from the server's is offered, not applied.
  const [restorable, setRestorable] = useState(() => {
    if (readOnly) return null
    const local = readLocal(id)
    return local?.dirty && !sameContent(local.draft, serverDraft) ? local.draft : null
  })
  const [draft, setDraft] = useState(serverDraft)
  const [status, setStatus] = useState('saved') // saved | saving | retrying | error | conflict
  const [detail, setDetail] = useState('')
  const [message, setMessage] = useState('')
  const [confirmingPublish, setConfirmingPublish] = useState(false)
  const [publishing, setPublishing] = useState(false)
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

  const saveRef = useRef(null) // lets save() reschedule itself
  const save = useCallback(async () => {
    clearTimeout(timer.current)
    if (inFlight.current || halted.current) return
    const sent = draftRef.current
    inFlight.current = true
    setStatus('saving')
    const { data, error } = await supabase
      .from('boards')
      .update(toRow(sent))
      .eq('id', id)
      .eq('updated_at', loadedAt.current)
      .select('updated_at')
    inFlight.current = false

    if (error) {
      // No error code means the request never reached the server (offline): keep retrying.
      // A code means the server refused it (e.g. empty title): wait for the next edit.
      if (error.code) {
        failures.current = 0
        setDetail(error.message)
        setStatus('error')
      } else {
        failures.current += 1
        setStatus('retrying')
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
    if (draftRef.current !== sent) {
      timer.current = setTimeout(() => saveRef.current(), SAVE_DELAY) // edited while saving
      setStatus('saving')
    } else {
      dirty.current = false
      writeLocal(id, sent, false)
      setStatus('saved')
    }
  }, [id])
  useEffect(() => {
    saveRef.current = save
  }, [save])

  const onChange = useCallback(
    (next) => {
      draftRef.current = next
      dirty.current = true
      setDraft(next)
      writeLocal(id, next, true)
      if (halted.current) return
      setStatus((s) => (s === 'retrying' ? s : 'saving'))
      clearTimeout(timer.current)
      timer.current = setTimeout(save, SAVE_DELAY)
    },
    [id, save]
  )

  useEffect(() => {
    const online = () => {
      if (dirty.current && !halted.current && !inFlight.current) save()
    }
    window.addEventListener('online', online)
    return () => {
      window.removeEventListener('online', online)
      clearTimeout(timer.current)
    }
  }, [save])

  async function overwrite() {
    const { data, error } = await supabase.from('boards').select('updated_at').eq('id', id).single()
    if (error || !data) {
      setMessage('Could not re-read the board; try again')
      return
    }
    loadedAt.current = data.updated_at
    halted.current = false
    setMessage('')
    save()
  }

  // Resolves true once nothing is left unsaved. Cancels the debounce, waits out an in-flight
  // save, and saves again if the draft changed meanwhile.
  async function flushSave() {
    for (let i = 0; i < 5; i++) {
      clearTimeout(timer.current)
      while (inFlight.current) await new Promise((r) => setTimeout(r, 50))
      if (halted.current) return false
      if (!dirty.current) return true
      await save()
    }
    return !dirty.current && !halted.current
  }

  async function publish() {
    setPublishing(true)
    setMessage('')
    if (!(await flushSave())) {
      setMessage('Could not save the latest edits; fix that before publishing')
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
    else setMessage(error.message)
  }

  function reload() {
    try {
      localStorage.removeItem(localKey(id))
    } catch {
      // nothing to clear
    }
    onReload()
  }

  function restore() {
    onChange(restorable)
    setRestorable(null)
  }

  const commitClue = useCallback(async (pair) => {
    const result = await findOrCreateClue(pair)
    if (result.data) setBank((b) => [result.data, ...b.filter((c) => c.id !== result.data.id)])
    return result
  }, [])

  const board = useMemo(() => toBoardRow(draft), [draft])
  // Every placement must be in the bank before publishing; Copy SQL only needs a valid board.
  const { errors } = useMemo(() => validateBoard(board, { requireClueId: !readOnly }), [board, readOnly])
  const sqlErrors = errors.filter((e) => e.rule !== 'clue-uncommitted')
  const publishBlocked = errors.length > 0 || status !== 'saved' || publishing
  const sql = useMemo(() => boardToSql(draft), [draft])

  async function fork() {
    setForking(true)
    setMessage('')
    const result = await forkBoard(id)
    if (result.error) {
      setMessage(result.error)
      setForking(false)
    } else navigate(`/author/${result.id}`)
  }

  async function refreshClue(placementId) {
    setRefreshing(placementId)
    setMessage('')
    const { error } = await supabase.rpc('refresh_snapshot', { p_board_id: id, p_placement_id: placementId })
    if (error) {
      setMessage(error.message)
      setRefreshing('')
    } else onReload()
  }

  async function copySql() {
    try {
      await navigator.clipboard.writeText(sql)
      setMessage('SQL copied')
    } catch {
      setMessage('Copy blocked by the browser: select the text below and copy it')
    }
  }

  return (
    <BoardEditor
      value={draft}
      onChange={onChange}
      readOnly={readOnly}
      bank={bank}
      onCommitClue={commitClue}
      requireClueId={!readOnly}
    >
      {readOnly ? (
        <div role="status" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', fontSize: 13 }}>
          <span>
            {row.status === 'published'
              ? `This board is published, ${row.listed ? 'listed' : 'unlisted'}: read-only.`
              : `This board is ${row.status}: read-only.`}
          </span>
          {canFork && (
            <button type="button" onClick={fork} disabled={forking} style={BUTTON}>
              Fork
            </button>
          )}
          {stale.map((s) => (
            <div
              key={s.id}
              style={{ flexBasis: '100%', display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}
            >
              <span>
                Clue {s.n}: “<bdi>{s.from}</bdi>” differs from your bank (“<bdi>{s.to}</bdi>”).
              </span>
              <button type="button" onClick={() => refreshClue(s.id)} disabled={!!refreshing} style={BUTTON}>
                Refresh clue text
              </button>
            </div>
          ))}
        </div>
      ) : (
        <>
          {restorable && (
            <div role="alert" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', fontSize: 13 }}>
              <span>Unsaved edits from this browser were found.</span>
              <button type="button" onClick={restore} style={BUTTON}>
                Restore them
              </button>
              <button type="button" onClick={() => setRestorable(null)} style={BUTTON}>
                Discard
              </button>
            </div>
          )}
          {status === 'conflict' ? (
            <div role="alert" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', fontSize: 13 }}>
              <span>This board changed elsewhere. Your edits are kept here but not saved.</span>
              <button type="button" onClick={reload} style={BUTTON}>
                Reload
              </button>
              <button type="button" onClick={overwrite} style={BUTTON}>
                Overwrite
              </button>
            </div>
          ) : (
            <p role="status" style={{ margin: 0, fontSize: 13 }}>
              {STATUS_TEXT[status]}
              {status === 'error' && detail ? `: ${detail}` : ''}
            </p>
          )}
        </>
      )}
      {!readOnly && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', fontSize: 13 }}>
          {confirmingPublish ? (
            <>
              <span>
                Publishing locks this board; to change it later you fork. It will be unlisted: only people with the link
                can play.
              </span>
              <button type="button" onClick={publish} disabled={publishing} style={BUTTON}>
                {publishing ? 'Publishing…' : 'Publish'}
              </button>
              <button type="button" onClick={() => setConfirmingPublish(false)} disabled={publishing} style={BUTTON}>
                Cancel
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setConfirmingPublish(true)}
                disabled={publishBlocked}
                style={{
                  ...BUTTON,
                  opacity: publishBlocked ? 0.5 : 1,
                  cursor: publishBlocked ? 'not-allowed' : 'pointer',
                }}
              >
                Publish
              </button>
              {errors.length > 0 && (
                <span>
                  Fix the {errors.length} validation error{errors.length === 1 ? '' : 's'} above to publish.
                </span>
              )}
              {errors.length === 0 && status !== 'saved' && <span>Waiting for the draft to save.</span>}
            </>
          )}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={copySql}
          disabled={sqlErrors.length > 0}
          style={{
            ...BUTTON,
            opacity: sqlErrors.length ? 0.5 : 1,
            cursor: sqlErrors.length ? 'not-allowed' : 'pointer',
          }}
        >
          Copy SQL
        </button>
      </div>
      {message && (
        <p role="status" style={{ margin: 0, fontSize: 13 }}>
          {message}
        </p>
      )}
      <textarea
        readOnly
        value={sql}
        dir="ltr"
        rows={14}
        style={{ ...INPUT, fontFamily: 'monospace', fontSize: 12, width: '100%' }}
      />
    </BoardEditor>
  )
}
