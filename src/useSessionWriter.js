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

// One writer per session id, outliving the page: unsaved writes keep retrying, and a return reattaches it, as a
// second writer could write a stale letter back. It leaves the map when disposed, so none disposed is handed out.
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

// Made on first use. Listeners attach on first subscribe (a render may be thrown away) and live as long as the
// writer: the network or tab coming back means retry now rather than wait out the backoff.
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
