// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { renderHook } from '@testing-library/react'
import { toBoardRow } from '../../boardSql'
import { useBoardChecks } from './useBoardChecks'

const placement = (r, c, over = {}) => ({
  clueCellPos: { r, c },
  path: [],
  snapshot: { clue: '', answer: '' },
  ...over,
})
const draftOf = (...placements) => ({
  id: 'b1',
  title: 't',
  rows: 3,
  cols: 3,
  cells: Array.from({ length: 3 }, () => Array.from({ length: 3 }, () => ({ role: 'open' }))),
  placements,
})

function checks(draft, over = {}) {
  const props = {
    draft,
    board: toBoardRow(draft),
    sel: null,
    selected: null,
    closed: false,
    pending: [],
    requireClueId: false,
    missingPictures: new Set(),
    ...over,
  }
  return renderHook(() => useBoardChecks(props)).result.current
}

describe('useBoardChecks', () => {
  it('tells the grid and the picker about the selected clue', () => {
    const selected = placement(0, 0, { path: [{ r: 0, c: 1 }] })
    const draft = draftOf(selected, placement(0, 0, { clueId: 'x' }))
    const out = checks(draft, { sel: 0, selected })
    expect(out.sharedCell).toEqual([0, 1])
    expect([...out.selPathOrder]).toEqual([['0,1', 1]])
    expect([...out.usedHere]).toEqual(['x'])
    expect(out.nextKeys.size).toBeGreaterThan(0)
    expect(out.renderBoard.placements).toHaveLength(1)
  })

  it('leaves the slot counts out without a bank or on a read-only board', () => {
    expect(checks(draftOf()).counts).toBeUndefined()
    expect(checks(draftOf(), { bank: [], readOnly: true }).counts).toBeUndefined()
    expect(checks(draftOf(), { bank: [] }).counts).toBeTruthy()
  })

  it('falls back to a plain grid on a path that cannot be analyzed', () => {
    const draft = draftOf(placement(0, 0, { path: [{ r: 9, c: 9 }] }))
    expect(checks(draft).analysis).toBeNull()
  })
})
