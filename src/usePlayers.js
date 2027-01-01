// @ts-check
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabaseClient'
import { CURSOR_MS, readCursor, throttle, withCursor } from './cursorSignal'
import { MAX_NAME, nameError, norm, pickFree, parseIdentity, resolveClash, roster, clean } from './playerIdentity'

export { MAX_NAME }

/** @import { RealtimeChannel } from '@supabase/supabase-js' */
/** @import { Player } from './playerIdentity.js' */

/** @typedef {{ from: string, to: string }} RenameNotice */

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
function loadIdentity(/** @type {string} */ sessionId) {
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

/** @param {string} sessionId @param {{ name: string | null, clientId: string }} identity */
function saveIdentity(sessionId, identity) {
  try {
    localStorage.setItem(PREFIX + sessionId, JSON.stringify({ ...identity, seen: Date.now() }))
  } catch {
    /* storage unavailable: identity just won't persist */
  }
}

function removeIdentity(/** @type {string} */ sessionId) {
  try {
    localStorage.removeItem(PREFIX + sessionId)
  } catch {
    /* storage unavailable */
  }
}

// Removes entries that expired or hold no name. One saved without a time starts its period now.
export function prunePlayers(/** @type {number} */ now) {
  try {
    // Collected first: removing while iterating would skip keys.
    const keys = Array.from({ length: localStorage.length }, (_, i) => /** @type {string} */ (localStorage.key(i)))
    for (const key of keys) {
      if (!key.startsWith(PREFIX)) continue
      // `key` was just listed, so it has a value.
      const raw = /** @type {string} */ (localStorage.getItem(key))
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
/** @param {string | null} raw @param {string} clientId @param {string} mine */
export function renamedElsewhere(raw, clientId, mine) {
  const stored = parseIdentity(raw)
  return stored.clientId === clientId && stored.name != null && norm(stored.name) !== norm(mine) ? stored.name : null
}

// Live roster via Supabase Presence. `rename` returns an error code or null; `notice` { from, to } is set when a
// clash took my name. A clash name lasts this visit only (the stored one is kept); a solved game stores nothing.
// `sendCursor(key)` tells the others which cell I am on (null: none); `cursors` maps their clientIds to theirs.
export function usePlayers(/** @type {string} */ sessionId, /** @type {boolean} */ solved) {
  const [identity] = useState(() => loadIdentity(sessionId))
  const [name, setName] = useState(identity.name)
  const [others, setOthers] = useState(/** @type {Player[]} */ ([]))
  const [notice, setNotice] = useState(/** @type {RenameNotice | null} */ (null))
  const [cursors, setCursors] = useState(() => /** @type {Map<string, string>} */ (new Map()))
  const myCursorRef = useRef(/** @type {string | null} */ (null))
  const signalRef = useRef(/** @type {ReturnType<typeof throttle> | null} */ (null))
  const { clientId } = identity

  const channelRef = useRef(/** @type {RealtimeChannel | null} */ (null))
  const subscribedRef = useRef(false)
  const mineRef = useRef(identity.name)
  const othersRef = useRef(/** @type {Player[]} */ ([]))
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
      const missingFrom = (/** @type {Player[]} */ some) => (/** @type {Player} */ o) =>
        !some.some((p) => p.clientId === o.clientId)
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
    const onStorage = (/** @type {StorageEvent} */ e) => {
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
    (/** @type {string} */ raw) => {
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

  const sendCursor = useCallback((/** @type {string | null} */ key) => {
    if (key === myCursorRef.current) return
    myCursorRef.current = key
    signalRef.current?.()
  }, [])

  return { name, clientId, others, rename, notice, cursors, sendCursor }
}

/** @typedef {ReturnType<typeof usePlayers>} Players */
