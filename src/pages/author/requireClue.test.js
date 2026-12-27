import { describe, expect, it } from 'vitest'
import { withClueRequirement, withMissingPictures, withoutEditing } from './requireClue'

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

describe('withoutEditing', () => {
  const issue = (rule, placementId) => ({ rule, placementId })
  const result = {
    errors: [issue('clue-uncommitted', 'p1'), issue('clue', 'p1'), issue('clue-uncommitted', 'p2')],
    warnings: [],
  }

  it('drops only the bank error, and only of the given clues', () => {
    expect(withoutEditing(result, ['p1']).errors).toEqual([issue('clue', 'p1'), issue('clue-uncommitted', 'p2')])
  })
  it('keeps the result when nothing is dropped', () => {
    expect(withoutEditing(result, [])).toBe(result)
  })
})
