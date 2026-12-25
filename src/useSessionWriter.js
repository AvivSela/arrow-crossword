import { useState, useSyncExternalStore } from 'react'
import { supabase } from './supabaseClient'
import { createSessionWriter } from './sessionWriter'
import { unsavedLetters } from './unsavedLetters'

// The session row, readable only by its id (`get_session`); the table itself is closed to the API.
const sessionQuery = (sessionId) => supabase.rpc('get_session', { p_session_id: sessionId })
export const readSession = (sessionId) => sessionQuery(sessionId).maybeSingle()

// How the session writer reaches Supabase.
const transport = (sessionId) => ({
  read: (signal) => sessionQuery(sessionId).abortSignal(signal).maybeSingle(),
  write: ({ rpc, args }, signal) => supabase.rpc(rpc, { p_session_id: sessionId, ...args }).abortSignal(signal),
})

// One writer per session id, outside the components: it outlives the page, so unsaved writes keep retrying after
// the player leaves, and coming back reattaches the same writer instead of making a second one that could write
// a stale letter back. A writer leaves the registry as it is disposed, so a disposed one is never handed out.
/** @type {Map<string, ReturnType<typeof createSessionWriter>>} */
const writers = new Map()

// Asks for confirmation before the tab closes or reloads, while a letter or the completion stamp is unsaved.
// One listener serves every writer: it stays while any of them is unsaved.
const warnBeforeUnload = (event) => {
  event.preventDefault()
  event.returnValue = ''
}
const unsavedWriters = new Set()
function setUnsaved(writer, unsaved) {
  if (unsaved) unsavedWriters.add(writer)
  else unsavedWriters.delete(writer)
  if (unsavedWriters.size) window.addEventListener('beforeunload', warnBeforeUnload)
  else window.removeEventListener('beforeunload', warnBeforeUnload)
}

// The writer for this session, made on first use. Rendering only makes it (a render may be thrown away): its
// window listeners are attached by the first subscribe and live as long as it does, since the network or the
// tab coming back is a reason to retry now instead of waiting out the backoff.
function writerFor(sessionId) {
  const known = writers.get(sessionId)
  if (known) return known
  const kickIfVisible = () => {
    if (document.visibilityState === 'visible') inner.kick()
  }
  let listening = false
  const inner = createSessionWriter({
    transport: transport(sessionId),
    kept: unsavedLetters(sessionId),
    onUnsaved: (unsaved) => setUnsaved(inner, unsaved),
    onDispose: () => {
      writers.delete(sessionId)
      setUnsaved(inner, false)
      window.removeEventListener('online', inner.kick)
      document.removeEventListener('visibilitychange', kickIfVisible)
    },
  })
  const writer = {
    ...inner,
    subscribe(listener) {
      if (!listening) {
        listening = true
        window.addEventListener('online', inner.kick)
        document.addEventListener('visibilitychange', kickIfVisible)
      }
      return inner.subscribe(listener)
    },
  }
  writers.set(sessionId, writer)
  return writer
}

// The session's writer (src/sessionWriter.js), which owns its letters and completion stamp, and what it shows
// now. `sessionId` must not change while mounted: SessionPage keys the page by board and session.
export function useSessionWriter(sessionId) {
  const [writer] = useState(() => writerFor(sessionId))
  const snapshot = useSyncExternalStore(writer.subscribe, writer.getSnapshot)
  return { writer, snapshot }
}
