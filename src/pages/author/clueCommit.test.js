import { describe, expect, it } from 'vitest'
import { entryKey, linkSaved, pendingClueIds, sweepTargets } from './clueCommit'

const clue = (text, answer, over = {}) => ({
  clueCellPos: { r: 0, c: 0 },
  path: [],
  snapshot: { clue: text, answer },
  ...over,
})
const typed = (over) => clue('שאלה', 'אב', over)
const other = (over) => clue('אחרת', 'גד', over)
const blank = () => clue('', '')
const key = entryKey(typed().snapshot)
const entry = { id: 'n1', clue: 'שאלה', answer: 'אב' }

describe('entryKey', () => {
  it('names the cleaned text, and nothing for what is no clue', () => {
    expect(entryKey({ clue: ' שאלה ', answer: 'אב ' })).toBe(key)
    expect(entryKey({ clue: 'שאלה', answer: '' })).toBeNull()
    expect(entryKey({ clue: '', answer: 'אב' })).toBeNull()
    expect(entryKey({ clue: 'שאלה', answer: 'אב', image: 'p.png' })).not.toBe(key)
  })
})

describe('pendingClueIds', () => {
  const placements = [typed(), other(), blank(), typed({ clueId: 'a' })]
  const named = placements.map((_, i) => ({ id: `p${i}` }))
  const ids = (over) => pendingClueIds(placements, named, { editing: null, committing: [], errors: {}, ...over })

  it('names the unlinked clue being edited, valid or not', () => {
    expect(ids({ editing: 2 })).toEqual(['p2'])
    expect(ids({ editing: 3 })).toEqual([])
    expect(ids()).toEqual([])
  })

  it('names the clues being saved, unless their save failed', () => {
    expect(ids({ committing: [key] })).toEqual(['p0'])
    expect(ids({ editing: 0, committing: [key], errors: { [key]: 'why' } })).toEqual([])
  })
})

describe('sweepTargets', () => {
  it('leaves out the clue being edited, the untouched ones and the failed ones', () => {
    const untouched = other()
    const placements = [typed(), untouched, other(), blank()]
    const targets = (over) => sweepTargets(placements, { editing: null, opened: [untouched], errors: {}, ...over })
    expect(targets()).toEqual([0, 2, 3])
    expect(targets({ editing: 2 })).toEqual([0, 3])
    expect(targets({ errors: { [key]: 'why' } })).toEqual([2, 3])
  })
})

describe('linkSaved', () => {
  const draft = (placements) => ({ id: 'b1', rows: 5, cols: 5, cells: [], placements })

  it('links every unlinked clue with that text and leaves the others the same objects', () => {
    const before = draft([typed(), other(), typed({ clueId: 'a' }), typed({ replacesId: 'old' })])
    const saved = linkSaved(before, key, entry)
    expect(saved.draft.placements[0].clueId).toBe('n1')
    expect(saved.draft.placements[3].clueId).toBe('n1')
    expect(saved.draft.placements[3]).not.toHaveProperty('replacesId')
    expect(saved.draft.placements[1]).toBe(before.placements[1])
    expect(saved.draft.placements[2]).toBe(before.placements[2])
    expect(saved.drop).toEqual(['old'])
  })

  it('does not drop the entry a clue goes back to', () => {
    expect(linkSaved(draft([typed({ replacesId: 'n1' })]), key, entry).drop).toEqual([])
  })

  it('drops the saved entry when no clue holds its text any more', () => {
    const before = draft([other()])
    const saved = linkSaved(before, key, entry)
    expect(saved.draft).toBe(before)
    expect(saved.drop).toEqual(['n1'])
  })
})
