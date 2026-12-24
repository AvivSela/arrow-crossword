// toIpuz (src/ipuz.js): a board as an ipuz ArrowWord. The golden file fixes the column flip as data, since a round
// trip through a reader would share a wrong flip and miss it.

import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { describe, it } from 'vitest'
import { toIpuz } from './ipuz.js'

const golden = JSON.parse(readFileSync(new URL('./__fixtures__/ipuz-golden.json', import.meta.url), 'utf8'))

const open = { role: 'open' }
const block = { role: 'block' }
const at = (r, c) => ({ r, c })
const clue = (clueCellPos, path, text, answer) => ({ clueCellPos, path, snapshot: { clue: text, answer } })
const board = (rows, cols, placements, over = {}) => ({
  id: 'b-0123456789',
  title: 'לוח',
  description: '',
  rows,
  cols,
  cells: Array.from({ length: rows }, () => Array.from({ length: cols }, () => open)),
  placements,
  ...over,
})
const io = { imageUrl: (src) => `https://example.test/${src}` }
const clues = (ipuz) => ipuz.clues.Clues

const sample = board(
  3,
  4,
  [
    clue(at(0, 0), [at(0, 1), at(0, 2), at(0, 3)], 'כוכב יום', 'שמש'),
    clue(at(1, 0), [at(1, 1), at(1, 2), at(1, 3)], 'הפך מחלש', 'חזק'),
    clue(at(1, 0), [at(2, 0), at(2, 1)], 'משקה חם וגם עלה', 'תה'),
  ],
  {
    title: 'לוח לדוגמה',
    description: 'קצר & קל',
    cells: [
      [open, open, open, open],
      [open, open, open, open],
      [open, open, open, block],
    ],
  }
)

describe('toIpuz', () => {
  it('writes the sample board as the fixed expected file', () => {
    assert.deepEqual(toIpuz(sample, io), golden)
  })

  it('writes a picture as blocks under it, a zone and a clue with its image', () => {
    const picture = {
      clueCellPos: at(1, 1),
      pictureAt: at(0, 0),
      path: [at(1, 2)],
      snapshot: { clue: 'חתול', answer: 'א', image: 'u/p.webp' },
    }
    const out = toIpuz(board(2, 5, [picture]), io)
    assert.deepEqual(out.zones, [{ rect: [3, 0, 4, 1], style: { image: 'https://example.test/u/p.webp' } }])
    assert.deepEqual(clues(out), [
      { location: [3, 1], cells: [[2, 1]], clue: 'חתול', answer: 'א', image: 'https://example.test/u/p.webp' },
    ])
    assert.deepEqual(out.puzzle, [
      [0, 0, 0, '#', '#'],
      [0, 0, 0, '#', '#'],
    ])
    assert.deepEqual(out.solution, [
      [0, 0, 0, '#', '#'],
      [0, 0, 'א', '#', '#'],
    ])
  })

  it('has no zones without a picture', () => {
    assert.equal('zones' in toIpuz(sample, io), false)
  })

  it('writes a crossing with a final letter as the regular letter, whatever the other answer holds', () => {
    const across = clue(at(0, 0), [at(0, 1), at(0, 2)], 'א', 'ים')
    const down = (answer) => clue(at(1, 2), [at(0, 2)], 'ב', answer)
    for (const placements of [
      [across, down('')],
      [down(''), across],
      [across, down('ם')],
    ]) {
      const out = toIpuz(board(2, 3, placements), io)
      assert.deepEqual(out.solution[0], ['מ', 'י', '#'])
    }
    assert.equal(clues(toIpuz(board(2, 3, [across]), io))[0].answer, 'ים')
  })

  it('keeps the spaces of an answer and fills only its letters', () => {
    const out = toIpuz(board(1, 5, [clue(at(0, 0), [at(0, 1), at(0, 2), at(0, 3), at(0, 4)], 'א', 'על יד')]), io)
    assert.equal(clues(out)[0].answer, 'על יד')
    assert.deepEqual(out.solution, [['ד', 'י', 'ל', 'ע', '#']])
  })

  it('keeps a path over a blocked cell while the grids show the block', () => {
    const cells = [[open, block, open]]
    const out = toIpuz(board(1, 3, [clue(at(0, 0), [at(0, 1), at(0, 2)], 'א', 'אב')], { cells }), io)
    assert.deepEqual(out.puzzle, [[0, '#', '#']])
    assert.deepEqual(out.solution, [['ב', '#', '#']])
    assert.deepEqual(clues(out)[0].cells, [
      [1, 0],
      [0, 0],
    ])
  })

  it('writes a clue with no path, and one with no answer', () => {
    const out = toIpuz(board(2, 2, [clue(at(0, 0), [], 'א', 'אב'), clue(at(1, 0), [at(1, 1)], 'ב', '')]), io)
    assert.deepEqual(clues(out)[0], { location: [1, 0], cells: [], clue: 'א', answer: 'אב' })
    assert.equal(clues(out)[1].answer, '')
    assert.equal(out.solution[1][0], 0)
  })

  it('escapes HTML in the title, description and clues', () => {
    const text = 'a<b> & &lt;'
    const escaped = 'a&lt;b&gt; &amp; &amp;lt;'
    const out = toIpuz(board(1, 2, [clue(at(0, 0), [], text, '')], { title: text, description: text }), io)
    assert.deepEqual([out.title, out.intro, clues(out)[0].clue], [escaped, escaped, escaped])
  })

  it('writes no ids or author details, and leaves the draft as it was', () => {
    const draft = structuredClone(sample)
    Object.assign(draft, { owner_id: 'owner-1', author: 'name', email: 'a@example.test' })
    draft.placements.forEach((p, i) => Object.assign(p, { id: `p${i}`, clueId: `clue-${i}` }))
    const before = structuredClone(draft)
    assert.deepEqual(toIpuz(draft, io), golden)
    assert.deepEqual(draft, before)
  })
})
