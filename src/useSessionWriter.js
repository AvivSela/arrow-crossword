import { useEffect, useState, useSyncExternalStore } from 'react'
import { supabase } from './supabaseClient'
import { createSessionWriter } from './sessionWriter'

// The session row, readable only by its id (`get_session`); the table itself is closed to the API.
const sessionQuery = (sessionId) => supabase.rpc('get_session', { p_session_id: sessionId })
export const readSession = (sessionId) => sessionQuery(sessionId).maybeSingle()

// How the session writer reaches Supabase.
const transport = (sessionId) => ({
  read: (signal) => sessionQuery(sessionId).abortSignal(signal).maybeSingle(),
  write: ({ rpc, args }, signal) => supabase.rpc(rpc, { p_session_id: sessionId, ...args }).abortSignal(signal),
})

// The mounted session's writer (src/sessionWriter.js), which owns its letters and completion stamp, and what it
// shows now. `sessionId` must not change while mounted.
export function useSessionWriter(sessionId) {
  const [writer] = useState(() => createSessionWriter({ transport: transport(sessionId) }))
  const snapshot = useSyncExternalStore(writer.subscribe, writer.getSnapshot)
  // The network is probably back: retry now instead of waiting out the backoff.
  useEffect(() => {
    window.addEventListener('online', writer.kick)
    return () => window.removeEventListener('online', writer.kick)
  }, [writer])
  return { writer, snapshot }
}
