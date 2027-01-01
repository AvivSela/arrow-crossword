import { describe, expect, it } from 'vitest'
import {
  pictureProblem,
  withClueRequirement,
  withMissingPictures,
  withoutEditing,
  withRemovedClues,
} from './requireClue'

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

describe('withRemovedClues', () => {
  const pictureAt = { r: 0, c: 0 }
  const clue = (over, answer = 'אב') => ({ pictureAt, snapshot: { clue: '', answer }, ...over })
  const board = { placements: [{ id: 'p1' }] }
  const errors = (...rules) => ({ errors: rules.map((rule) => ({ rule, placementId: 'p1' })), warnings: [] })
  const removed = new Map([['gone', 'אב']])
  const rules = (result, p, map = removed) => withRemovedClues(result, board, [p], map).errors.map((e) => e.rule)

  it('says once that the clue was removed, in place of what follows from it', () => {
    const result = errors('image-src', 'length-match', 'answer-charset')
    expect(rules(result, clue({ clueId: 'gone' }))).toEqual(['length-match', 'answer-charset', 'clue-removed'])
  })
  it('also hides the errors of an answer that was not kept', () => {
    const result = errors('image-src', 'answer-charset')
    expect(rules(result, clue({ clueId: 'gone' }, ''), new Map([['gone', null]]))).toEqual(['clue-removed'])
  })
  it('still says it after an edit unlinked the clue', () => {
    expect(rules(errors('clue-uncommitted'), clue({ replacesId: 'gone' }))).toEqual(['clue-removed'])
  })
  it('keeps the result once there is a picture, a text definition, or nothing was removed', () => {
    const result = errors('clue-text')
    const pictured = clue({ replacesId: 'gone', snapshot: { clue: '', answer: 'אב', image: 'a.webp' } })
    for (const p of [pictured, clue({ replacesId: 'gone', pictureAt: undefined }), clue({ clueId: 'here' })].concat(
      clue({ clueId: 'gone', pictureAt: undefined })
    )) {
      expect(withRemovedClues(result, board, [p], removed)).toBe(result)
    }
    expect(withRemovedClues(result, board, [clue({ clueId: 'gone' })])).toBe(result)
  })
  it('tells the form a removal apart from a missing file', () => {
    expect(pictureProblem(clue({ clueId: 'gone' }), new Set(), removed)).toEqual({ rule: 'clue-removed', kept: true })
    const missing = clue({ clueId: 'here', snapshot: { clue: '', answer: 'אב', image: 'x' } })
    expect(pictureProblem(missing, new Set(['x']), removed)).toEqual({ rule: 'image-missing' })
    expect(pictureProblem(missing, new Set(), removed)).toBeNull()
  })
})
