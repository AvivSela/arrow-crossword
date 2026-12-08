/* global process */
// Runs scripts/rls-smoke.mjs against a fake client (no network) to check that its board write
// checks pass only on a permission error.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const server = vi.hoisted(() => ({ writes: {} }))

vi.mock('@supabase/supabase-js', () => {
  const from = (table) => {
    let op = 'select'
    const q = new Proxy(
      {},
      {
        get: (_, name) => {
          if (name === 'then') {
            const board = { id: 'board-1', title: 't', status: 'published' }
            const result = table === 'boards' && op !== 'select' ? server.writes[op] : { data: [board], error: null }
            return (resolve) => resolve(result)
          }
          return () => {
            if (['insert', 'update', 'delete'].includes(name)) op = name
            return q
          }
        },
      }
    )
    return q
  }
  const rpc = () => {
    const result = { data: null, error: { code: '42501', message: 'denied' } }
    return { maybeSingle: async () => result, then: (resolve) => resolve(result) }
  }
  return { createClient: () => ({ from, rpc }) }
})

const denied = { data: null, error: { code: '42501', message: 'permission denied' } }

async function smoke() {
  vi.resetModules()
  await import('../scripts/rls-smoke.mjs')
  return console.log.mock.calls.map(([line]) => line)
}

beforeEach(() => {
  vi.stubEnv('VITE_SUPABASE_URL', 'http://stub.invalid')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'stub')
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(process, 'exit').mockImplementation(() => {})
  server.writes = { insert: denied, update: denied, delete: denied }
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

describe.each(['insert', 'update', 'delete'])('rls-smoke: %s on boards', (op) => {
  const verdict = async () => (await smoke()).find((line) => line.includes(`${op} on boards rejected`))

  it('passes on a permission error', async () => {
    expect(await verdict()).toMatch(/^PASS/)
  })

  it.each([
    ['no error and no rows (the privilege is granted)', { data: [], error: null }],
    ['an error that is not about permission', { data: null, error: { code: '23514', message: 'check' } }],
  ])('fails on %s', async (_, result) => {
    server.writes[op] = result
    expect(await verdict()).toMatch(/^FAIL/)
  })
})
