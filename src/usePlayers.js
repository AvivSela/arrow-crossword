import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabaseClient'
import { CURSOR_MS, readCursor, throttle, withCursor } from './cursorSignal'
import { MAX_NAME, nameError, norm, pickFree, parseIdentity, resolveClash, roster, clean } from './playerIdentity'

export { MAX_NAME }

const PREFIX = 'player:'
// An entry not used for this long is removed on the next page load.
const KEEP_MS = 30 * 24 * 60 * 60 * 1000

function newClientId() {
  try {
    return crypto.randomUUID()
  } catch {
    /* insecure context: fall back below */
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
}

// name is null until one has been picked (first join).
function loadIdentity(sessionId) {
  let raw = null
  try {
    raw = localStorage.getItem(PREFIX + sessionId)
  } catch {
    /* storage unavailable: use a fresh identity */
  }
  const { name, clientId: stored } = parseIdentity(raw)
  const clientId = stored || newClientId()
  // Saved on every visit: that is what keeps the entry from expiring.
  if (name != null) saveIdentity(sessionId, { name, clientId })
  return { name, clientId }
}

function saveIdentity(sessionId, identity) {
  try {
    localStorage.setItem(PREFIX + sessionId, JSON.stringify({ ...identity, seen: Date.now() }))
  } catch {
    /* storage unavailable: identity just won't persist */
  }
}

function removeIdentity(sessionId) {
  try {
    localStorage.removeItem(PREFIX + sessionId)
  } catch {
    /* storage unavailable */
  }
}

// Removes entries that expired or hold no name. One saved without a time starts its period now.
export function prunePlayers(now) {
  try {
    // Collected first: removing while iterating would skip keys.
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))
    for (const key of keys) {
      if (!key.startsWith(PREFIX)) continue
      const raw = localStorage.getItem(key)
      const identity = parseIdentity(raw)
      if (identity.name == null) {
        localStorage.removeItem(key)
        continue
      }
      const { seen } = JSON.parse(raw)
      if (typeof seen !== 'number') localStorage.setItem(key, JSON.stringify({ ...identity, seen: now }))
      else if (now - seen > KEEP_MS) localStorage.removeItem(key)
    }
  } catch {
    /* storage unavailable: nothing was kept */
  }
}

// The name another tab of this browser gave this player, from the changed storage value; null when it is
// not a rename of mine (other player, removed, unchanged or invalid).
export function renamedElsewhere(raw, clientId, mine) {
  const stored = parseIdentity(raw)
  return stored.clientId === clientId && stored.name != null && norm(stored.name) !== norm(mine) ? stored.name : null
}

// Live roster via Supabase Presence. Returns my name, the other members, a
// rename(name) that returns an error code (or null), and a notice { from, to }
// set when my name was taken away by a clash. The page turns both into text.
// A name given by a clash lasts for this visit only; the stored one is kept.
// A solved game keeps nothing in storage.
// `sendCursor(key)` tells the others which cell I am on (null: none); `cursors` maps their clientIds to theirs.
export function usePlayers(sessionId, solved) {
  const [identity] = useState(() => loadIdentity(sessionId))
  const [name, setName] = useState(identity.name)
  const [others, setOthers] = useState([])
  const [notice, setNotice] = useState(null)
  const [cursors, setCursors] = useState(() => new Map())
  const myCursorRef = useRef(null)
  const signalRef = useRef(null)
  const { clientId } = identity

  const channelRef = useRef(null)
  const subscribedRef = useRef(false)
  const mineRef = useRef(identity.name)
  const othersRef = useRef([])
  // Counts over the whole visit, so rejoining the channel does not reset it.
  const clashRenamesRef = useRef(0)

  const publish = useCallback(() => {
    if (subscribedRef.current && mineRef.current != null) {
      channelRef.current?.track({ clientId, name: mineRef.current })
    }
  }, [clientId])

  useEffect(() => {
    let cancelled = false
    const channel = supabase.channel(`presence:${sessionId}`, { config: { presence: { key: clientId } } })
    channelRef.current = channel
    // Nobody to tell while I am alone: whoever joins is told then.
    const signal = throttle(() => {
      // Not while disconnected: `send` would fall back to an HTTP request for a position that is soon stale.
      if (channel.state !== 'joined' || !othersRef.current.length) return
      channel.send({ type: 'broadcast', event: 'cursor', payload: { clientId, key: myCursorRef.current } })
    }, CURSOR_MS)
    signalRef.current = signal
    // Broadcasts are not replayed: someone new, or everyone after I reconnect, has not heard where I am.
    const tellWhereIAm = () => myCursorRef.current != null && signal()

    const resolve = () => {
      if (cancelled) return
      const list = roster(channel.presenceState(), clientId)
      const missingFrom = (some) => (o) => !some.some((p) => p.clientId === o.clientId)
      const left = othersRef.current.filter(missingFrom(list))
      const arrived = list.some(missingFrom(othersRef.current))
      othersRef.current = list
      setOthers(list)
      if (left.length) setCursors((prev) => left.reduce((map, o) => withCursor(map, { ...o, key: null }), prev))
      if (arrived) tellWhereIAm()
      const mine = mineRef.current
      let next
      if (mine == null) {
        // The first pick needs some name even when every number is taken.
        next = pickFree(new Set(list.map((o) => norm(o.name)))) ?? pickFree(new Set())
        saveIdentity(sessionId, { name: next, clientId })
      } else {
        next = resolveClash(mine, clientId, list, clashRenamesRef.current)
        if (next == null) return
        clashRenamesRef.current += 1
        setNotice({ from: mine, to: next })
      }
      mineRef.current = next
      setName(next)
      publish()
    }

    channel
      .on('presence', { event: 'sync' }, resolve)
      .on('broadcast', { event: 'cursor' }, ({ payload }) => {
        const cursor = readCursor(payload)
        if (cursor && cursor.clientId !== clientId) setCursors((prev) => withCursor(prev, cursor))
      })
      .subscribe((status) => {
        if (cancelled || status !== 'SUBSCRIBED') return
        subscribedRef.current = true
        // Moves made while I was away are lost: show none until each is sent again, rather than old positions.
        setCursors(new Map())
        // First join (no name yet) waits for the first sync to pick one.
        publish()
        tellWhereIAm()
      })

    return () => {
      cancelled = true
      signal.cancel()
      signalRef.current = null
      if (subscribedRef.current) channel.untrack()
      subscribedRef.current = false
      channelRef.current = null
      supabase.removeChannel(channel)
    }
  }, [sessionId, clientId, publish])

  // Another tab of this browser renamed me: follow it, or this tab keeps announcing the old name over the new one.
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== PREFIX + sessionId || solved || mineRef.current == null) return
      const next = renamedElsewhere(e.newValue, clientId, mineRef.current)
      if (next == null) return
      mineRef.current = next
      setName(next)
      setNotice(null)
      publish()
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [sessionId, clientId, solved, publish])

  // `name` is a dependency because the first pick stores it, possibly after the game is known to be solved.
  useEffect(() => {
    if (solved) removeIdentity(sessionId)
  }, [solved, name, sessionId])

  const rename = useCallback(
    (raw) => {
      const error = nameError(raw, mineRef.current, othersRef.current)
      if (error) return error
      const next = clean(raw)
      mineRef.current = next
      // Not stored once solved: an unchanged name would not run the removal above again.
      if (!solved) saveIdentity(sessionId, { name: next, clientId })
      setName(next)
      setNotice(null)
      publish()
      return null
    },
    [sessionId, clientId, publish, solved]
  )

  const sendCursor = useCallback((key) => {
    if (key === myCursorRef.current) return
    myCursorRef.current = key
    signalRef.current?.()
  }, [])

  return { name, clientId, others, rename, notice, cursors, sendCursor }
}
