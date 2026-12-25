import { describe, expect, it } from 'vitest'
import { withClueRequirement, withMissingPictures } from './requireClue'

const ok = { errors: [], warnings: [] }

describe('withClueRequirement', () => {
  it('adds an error when there are no placements', () => {
    expect(withClueRequirement(ok, { placements: [] }).errors.map((e) => e.rule)).toEqual(['no-clues'])
  })
  it('keeps the result when there is a placement', () => {
    expect(withClueRequirement(ok, { placements: [{ id: 'p' }] })).toBe(ok)
  })
})

describe('withMissingPictures', () => {
  const picture = (image) => ({ snapshot: { image } })
  const board = { placements: [{ id: 'p1', snapshot: {} }, { id: 'p2', ...picture('gone') }, picture('gone')] }

  it('adds an error for each clue whose picture is missing', () => {
    const { errors } = withMissingPictures(ok, board, new Set(['gone']))
    expect(errors.map((e) => [e.rule, e.placementId])).toEqual([
      ['image-missing', 'p2'],
      ['image-missing', '#2'],
    ])
  })
  it('keeps the result when no picture is missing', () => {
    expect(withMissingPictures(ok, board, new Set())).toBe(ok)
  })
})
