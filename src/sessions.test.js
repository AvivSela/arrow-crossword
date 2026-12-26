// @vitest-environment jsdom
// "Play again" (ADR 0063), against a client that keeps the session rows in a map.

import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useStartSession } from './sessions.js'

const db = vi.hoisted(() => ({ rows: new Map(), down: false }))
const navigate = vi.hoisted(() => vi.fn(() => true))

vi.mock('./useNavigateWhileMounted', () => ({ useNavigateWhileMounted: () => navigate }))
vi.mock('./supabaseClient', () => ({
  supabase: {
    from: () => ({
      insert: async (row) => {
        if (db.down) return { error: { message: 'down' }, status: 429 }
        if (db.rows.has(row.id)) return { error: { code: '23505' }, status: 409 }
        db.rows.set(row.id, { ...row, completed_at: null })
        return { error: null, status: 201 }
      },
    }),
    rpc: (name, { p_session_id }) => ({
      maybeSingle: async () => ({ data: db.rows.get(p_session_id) ?? null, error: null }),
    }),
  },
}))

const FINISHED = '11111111-1111-4111-8111-111111111111'

// One player's press; returns the session id they were sent to, and the hook's result.
async function press(previousId, boardId = 'b1') {
  navigate.mockClear()
  const { result } = renderHook(() => useStartSession(boardId, 'Title', previousId))
  await act(() => result.current.start())
  return { id: navigate.mock.calls[0]?.[0].split('#')[1], result }
}

beforeEach(() => {
  db.rows.clear()
  db.down = false
})

describe('useStartSession after a finished game', () => {
  it('sends everyone who plays again to one new game', async () => {
    const first = await press(FINISHED)
    const second = await press(FINISHED.toUpperCase())
    expect(first.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
    expect(first.id).not.toBe(FINISHED)
    expect(second.id).toBe(first.id)
    expect(db.rows.size).toBe(1)
  })

  it('passes over a game of that line that is already finished', async () => {
    const { id } = await press(FINISHED)
    db.rows.get(id).completed_at = '2026-12-26T00:00:00Z'
    const late = await press(FINISHED)
    const onFromThere = await press(id)
    expect(late.id).not.toBe(id)
    expect(late.id).toBe(onFromThere.id)
  })

  it('says why when the game is neither created nor there', async () => {
    db.down = true
    const { id, result } = await press(FINISHED)
    expect(id).toBeUndefined()
    expect(result.current.failed).toBe('startThrottled')
  })

  it('passes over a row of another board', async () => {
    const { id } = await press(FINISHED)
    db.rows.get(id).board_id = 'other'
    const first = await press(FINISHED)
    const second = await press(FINISHED)
    expect(first.id).not.toBe(id)
    expect(db.rows.get(first.id).board_id).toBe('b1')
    expect(second.id).toBe(first.id)
  })

  it('starts a game of its own where the browser cannot hash', async () => {
    const { subtle } = crypto
    Object.defineProperty(crypto, 'subtle', { value: undefined, configurable: true })
    try {
      const first = await press(FINISHED)
      const second = await press(FINISHED)
      expect(second.id).not.toBe(first.id)
    } finally {
      Object.defineProperty(crypto, 'subtle', { value: subtle, configurable: true })
    }
  })

  it('starts an unrelated game without a finished one', async () => {
    const first = await press(undefined)
    const second = await press(undefined)
    expect(second.id).not.toBe(first.id)
  })
})
