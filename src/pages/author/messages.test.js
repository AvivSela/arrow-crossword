import { describe, expect, it } from 'vitest'
import { publishMessage, saveRejectedDetail, toMessage } from './messages'

describe('publishMessage', () => {
  it('keeps the rule the server reported', () => {
    expect(publishMessage({ message: 'invalid board: adjacency: p1 clueCellPos is not adjacent to path[0]' })).toEqual({
      key: 'publishInvalid',
      detail: 'adjacency: p1 clueCellPos is not adjacent to path[0]',
    })
  })

  it('leaves other errors as they were', () => {
    expect(publishMessage({ message: 'a board needs at least one clue' })).toEqual({
      raw: 'a board needs at least one clue',
    })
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
