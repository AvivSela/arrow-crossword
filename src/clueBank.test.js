// Asserts the bank reads page past the API row cap, which cuts a select without an error.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { findOrCreateClue, listAllForResolution, listClues } from './clueBank.js'

const server = vi.hoisted(() => ({ rows: [], cap: 1000, error: null, insertError: null }))

vi.mock('./supabaseClient', () => {
  const query = () => {
    let from = 0
    let to = Infinity
    const q = {
      select: () => q,
      is: () => q,
      in: () => q,
      insert: () => ({ select: () => Promise.resolve({ data: null, error: server.insertError }) }),
      order: () => q,
      range: (a, b) => {
        from = a
        to = b
        return q
      },
      then: (resolve, reject) => {
        const data = server.error ? null : server.rows.slice(from, Math.min(to + 1, from + server.cap))
        return Promise.resolve({ data, error: server.error }).then(resolve, reject)
      },
    }
    return q
  }
  return { supabase: { from: query } }
})

beforeEach(() => {
  server.rows = Array.from({ length: 2345 }, (_, i) => ({ id: `c${i}` }))
  server.cap = 1000
  server.error = null
})

describe.each([
  ['listClues', listClues],
  ['listAllForResolution', listAllForResolution],
])('%s', (_, list) => {
  it.each([1000, 300, 5000])('returns every row when the server caps a response at %i', async (cap) => {
    server.cap = cap
    expect(await list()).toEqual({ data: server.rows, error: null })
  })

  it('reports an error and no rows', async () => {
    server.error = { message: 'nope' }
    expect(await list()).toEqual({ data: null, error: server.error })
  })
})

describe('findOrCreateClue', () => {
  it('finds a pair stored beyond the row cap instead of inserting it again', async () => {
    const wanted = { id: 'c2000', clue: 'כוכב יום', answer: 'שמש', archived_at: null }
    server.rows[2000] = wanted
    expect(await findOrCreateClue(wanted)).toEqual({ data: wanted })
  })
})

describe('findOrCreateClue at the clue limit', () => {
  it('names the refusal of a new row, so it is not read as another limit', async () => {
    server.insertError = { code: '54000', message: 'clue limit reached (10000)' }
    const { error } = await findOrCreateClue({ clue: 'כוכב יום', answer: 'שמש' })
    expect(error).toMatchObject({ reason: 'clueLimit', code: '54000' })
  })
})
