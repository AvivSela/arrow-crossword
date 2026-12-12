import { describe, expect, it } from 'vitest'
import { publishMessage } from './messages'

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
