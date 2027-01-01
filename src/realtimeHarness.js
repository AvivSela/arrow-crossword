// A stand-in for Supabase Realtime, for the hook tests: channels record what the code under test does, and the test
// plays the server's side.

import { vi } from 'vitest'

function fakeChannel(name, options) {
  const handlers = []
  let onStatus
  let presence = {}
  const channel = {
    name,
    options,
    state: 'closed',
    send: vi.fn(),
    track: vi.fn(),
    untrack: vi.fn(),
    presenceState: () => presence,
    on(type, { event }, handler) {
      handlers.push({ type, event, handler })
      return channel
    },
    subscribe(listener) {
      onStatus = listener
      return channel
    },
    // The server's side.
    status(status) {
      if (status === 'SUBSCRIBED') channel.state = 'joined'
      onStatus(status)
    },
    broadcast(event, payload) {
      for (const h of handlers) if (h.type === 'broadcast' && h.event === event) h.handler({ payload })
    },
    // Replaces who is present, as [clientId, name] pairs, and reports it.
    sync(members = []) {
      presence = Object.fromEntries(members.map(([clientId, name]) => [clientId, [{ clientId, name }]]))
      for (const h of handlers) if (h.type === 'presence' && h.event === 'sync') h.handler()
    },
  }
  return channel
}

export function realtime() {
  const channels = []
  return {
    channels,
    channel: vi.fn((name, options) => {
      const made = fakeChannel(name, options)
      channels.push(made)
      return made
    }),
    removeChannel: vi.fn(),
    latest: () => channels.at(-1),
  }
}
