// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fromRow } from '../../boardDrafts'
import { usePublishChecks } from './usePublishChecks'

vi.mock('../../boardImages', async (original) => ({ ...(await original()), isImageMissing: async () => true }))
vi.mock('../../supabaseClient', () => ({ supabase: {} }))

afterEach(cleanup)

const placement = { clueCellPos: { r: 0, c: 0 }, path: [1, 2, 3].map((c) => ({ r: 0, c })), clueId: 'c1' }
const bank = new Map([['c1', { id: 'c1', clue: 'x', answer: 'אבג', image: 'gone.png' }]])
const cells = [['blocked', 'empty', 'empty', 'empty'], ...Array.from({ length: 3 }, () => Array(4).fill('blocked'))]
const draftOf = (placements) => fromRow({ id: 'b1', title: 'T', rows: 4, cols: 4, cells, placements }, bank)
const pending = []

describe('usePublishChecks', () => {
  it('asks about pictures, then reports a missing file as an error', async () => {
    const draft = draftOf([placement])
    const { result } = renderHook(() => usePublishChecks({ draft, readOnly: false, pending }))
    expect(result.current.checking).toBe(true)
    const before = result.current.errors.length
    await act(async () => {})
    expect(result.current.checking).toBe(false)
    expect([...result.current.missing]).toEqual(['gone.png'])
    expect(result.current.errors.length).toBe(before + 1)
  })

  it('requires a bank clue only of a draft', async () => {
    const draft = draftOf([placement])
    delete draft.placements[0].clueId
    const rulesFor = async (readOnly) => {
      const { result } = renderHook(() => usePublishChecks({ draft, readOnly, pending }))
      await act(async () => {})
      return result.current.errors.map((e) => e.rule)
    }
    expect(await rulesFor(false)).toContain('clue-uncommitted')
    expect(await rulesFor(true)).not.toContain('clue-uncommitted')
  })
})
