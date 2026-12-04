// The board_likes querier, against a client that records what it is asked.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { isLikeLimit, likeBoard, listLikedBoards, listLikedIds, unlikeBoard } from './likes.js'

const db = vi.hoisted(() => ({ calls: [], reply: {} }))

vi.mock('./supabaseClient', () => {
  const builder = {
    then: (resolve, reject) => Promise.resolve(db.reply).then(resolve, reject),
  }
  for (const name of ['from', 'select', 'insert', 'delete', 'eq', 'order']) {
    builder[name] = (...args) => {
      db.calls.push([name, ...args])
      return builder
    }
  }
  return { supabase: builder }
})

const failure = { code: '42501', message: 'permission denied' }

beforeEach(() => {
  db.calls = []
  db.reply = { data: null, error: null }
})

describe('listLikedIds', () => {
  it('returns the board ids', async () => {
    db.reply = { data: [{ board_id: 'b1' }, { board_id: 'b2' }], error: null }
    expect(await listLikedIds()).toEqual({ data: ['b1', 'b2'], error: null })
    expect(db.calls).toEqual([
      ['from', 'board_likes'],
      ['select', 'board_id'],
    ])
  })
  it('keeps an error', async () => {
    db.reply = { data: null, error: failure }
    expect((await listLikedIds()).error).toBe(failure)
  })
})

describe('listLikedBoards', () => {
  it('maps rows to boards, asking for published ones only, newest like first', async () => {
    const boards = [
      { id: 'b2', title: 'two', rows: 4, cols: 5 },
      { id: 'b1', title: 'one', rows: 6, cols: 7 },
    ]
    db.reply = { data: boards.map((b) => ({ created_at: '2026-12-01T00:00:00Z', boards: b })), error: null }
    expect(await listLikedBoards()).toEqual({ data: boards, error: null })
    expect(db.calls).toEqual([
      ['from', 'board_likes'],
      ['select', 'created_at, boards!inner(id, title, rows, cols)'],
      ['eq', 'boards.status', 'published'],
      ['order', 'created_at', { ascending: false }],
    ])
  })
  it('keeps an error', async () => {
    db.reply = { data: null, error: failure }
    expect((await listLikedBoards()).error).toBe(failure)
  })
})

describe('likeBoard', () => {
  it('inserts the board id only', async () => {
    expect((await likeBoard('b1')).error).toBeNull()
    expect(db.calls).toEqual([
      ['from', 'board_likes'],
      ['insert', { board_id: 'b1' }],
    ])
  })
  it('counts a duplicate as success', async () => {
    db.reply = { error: { code: '23505', message: 'duplicate key' } }
    expect((await likeBoard('b1')).error).toBeNull()
  })
  it('keeps other errors', async () => {
    db.reply = { error: failure }
    expect((await likeBoard('b1')).error).toBe(failure)
  })
})

describe('unlikeBoard', () => {
  it('deletes by board id', async () => {
    expect((await unlikeBoard('b1')).error).toBeNull()
    expect(db.calls).toEqual([['from', 'board_likes'], ['delete'], ['eq', 'board_id', 'b1']])
  })
  it('keeps an error', async () => {
    db.reply = { error: failure }
    expect((await unlikeBoard('b1')).error).toBe(failure)
  })
})

describe('isLikeLimit', () => {
  it('recognises the quota error only', () => {
    expect(isLikeLimit({ code: '54000', message: 'like limit reached (500)' })).toBe(true)
    expect(isLikeLimit(failure)).toBe(false)
    expect(isLikeLimit(new TypeError('Failed to fetch'))).toBe(false)
    expect(isLikeLimit(undefined)).toBe(false)
  })
})
