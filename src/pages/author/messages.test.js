import { describe, expect, it } from 'vitest'
import { publishMessage, saveRejectedDetail, toMessage } from './messages'

describe('publishMessage', () => {
  it('keeps the numbers of the clues the server named, and none of its text', () => {
    const message =
      'invalid board: crossing-agreement: p12 cell (1,0) has "א" but another answer has "ב"; ' +
      'blocked-cell: p2 path[1] (1,1) is a block cell; adjacency: p2 clueCellPos is not adjacent to path[0]'
    expect(publishMessage({ message })).toEqual({ key: 'publishInvalid', clues: [2, 12] })
  })

  it('names no clue when the server names none', () => {
    const message = 'invalid board: structure: cells must be a rows x cols array'
    expect(publishMessage({ message })).toEqual({ key: 'publishInvalid', clues: [] })
  })

  it('tells a missing picture file apart', () => {
    const message = 'invalid board: picture-missing: p1 p3'
    expect(publishMessage({ message })).toEqual({ key: 'publishPictureGone', clues: [1, 3] })
  })

  it('leaves other errors as they were', () => {
    expect(publishMessage({ message: 'a board needs at least one clue' })).toEqual({
      raw: 'a board needs at least one clue',
    })
  })

  it('names a clue that has left the bank', () => {
    const message = 'a clue was not found in your clue bank'
    expect(publishMessage({ message })).toEqual({ key: 'publishClueGone' })
  })
})

describe('toMessage', () => {
  it('names a duplicate clue instead of showing the constraint', () => {
    expect(toMessage({ code: '23505', message: 'duplicate key value violates unique constraint "x"' })).toEqual({
      key: 'clueDuplicate',
    })
  })
})

describe('saveRejectedDetail', () => {
  it('hides a constraint text and keeps any other', () => {
    expect(saveRejectedDetail({ code: '23514', message: 'violates check constraint' })).toBeNull()
    expect(saveRejectedDetail({ code: '42501', message: 'denied' })).toEqual({ raw: 'denied' })
  })
})
