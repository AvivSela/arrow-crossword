import { describe, expect, it } from 'vitest'
import { withClueRequirement } from './requireClue'

const ok = { errors: [], warnings: [] }

describe('withClueRequirement', () => {
  it('adds an error when there are no placements', () => {
    expect(withClueRequirement(ok, { placements: [] }).errors.map((e) => e.rule)).toEqual(['no-clues'])
  })
  it('keeps the result when there is a placement', () => {
    expect(withClueRequirement(ok, { placements: [{ id: 'p' }] })).toBe(ok)
  })
})
