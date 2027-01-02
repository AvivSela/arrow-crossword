import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import he from './copy/author.he.js'
import en from './copy/author.en.js'
import { RULES, validateBoard } from './validateBoard.js'
import { withClueRequirement } from './pages/author/requireClue.js'

// A new rule must be worded for authors, in both languages: no raw English message reaches the editor.
describe('validation rules', () => {
  const source = readFileSync(new URL('./validateBoard.js', import.meta.url), 'utf8')
  const used = new Set([
    ...[...source.matchAll(/\b(?:err|warn)\(\s*'([a-z-]+)'/g)].map((m) => m[1]),
    ...[...source.matchAll(/rule: '([a-z-]+)'/g)].map((m) => m[1]),
    'no-clues', // added by the editor (requireClue.js), like the next two
    'image-missing',
    'clue-removed',
  ])

  it('lists every rule that the validator or the editor can report', () => {
    expect([...used].sort()).toEqual([...RULES].sort())
  })

  for (const [lang, copy] of [
    ['he', he],
    ['en', en],
  ]) {
    it(`has plain wording for every rule (${lang})`, () => {
      expect(Object.keys(copy.issues.rules).sort()).toEqual([...RULES].sort())
      const x = {
        letters: 4,
        cells: 3,
        noPath: false,
        maxAnswer: 30,
        maxPerCell: 2,
        at: 2,
        letter: 'א',
        other: 'x',
        otherLetter: 'ב',
      }
      for (const rule of RULES) {
        const text = copy.issues.rules[rule](x)
        expect(text, rule).toMatch(/\S/)
        expect(text, rule).not.toMatch(/\[|\bp\d+\b|snapshot\./) // no rule code, placement id or field name
      }
    })
  }

  it('reports the empty-board rule through the editor wrapper', () => {
    expect(
      withClueRequirement(validateBoard({ rows: 1, cols: 1, cells: [[{ role: 'open' }]], placements: [] }), {
        placements: [],
      }).errors[0].rule
    ).toBe('no-clues')
  })
})
