// Asserts the editor draft <-> boards row mapping in src/boardDrafts.js is lossless,
// using a fixture with inline text and a two-clue cell. No test framework.
//
//   node scripts/draft-roundtrip.mjs

import { strict as assert } from 'node:assert'
import { forkRow, fromRow, toRow } from '../src/boardDrafts.js'

const open = { role: 'open' }
const draft = {
  id: 'b-0123456789',
  title: 'לוח בדיקה',
  rows: 3,
  cols: 4,
  cells: [
    [open, open, open, open],
    [open, open, open, { role: 'block' }],
    [open, open, open, open],
  ],
  placements: [
    // Two clues share the clue cell (0,0).
    { clueCellPos: { r: 0, c: 0 }, path: [{ r: 0, c: 1 }, { r: 0, c: 2 }, { r: 0, c: 3 }], snapshot: { clue: 'מילת ברכה', answer: 'שלום' } },
    { clueCellPos: { r: 0, c: 0 }, path: [{ r: 1, c: 0 }, { r: 1, c: 1 }, { r: 1, c: 2 }], snapshot: { clue: 'כוכב יום', answer: 'שמש' } },
    // Unfinished placement (no path yet) must survive too.
    { clueCellPos: { r: 2, c: 0 }, path: [], snapshot: { clue: '', answer: '' } },
  ],
}

const row = toRow(draft)
assert.deepEqual(Object.keys(row).sort(), ['cells', 'cols', 'placements', 'rows', 'title'])
assert.deepEqual(Object.keys(row.placements[0]).sort(), ['answer', 'clue', 'clueCellPos', 'path'])
assert.equal(row.placements[0].clue, 'מילת ברכה')

// The id is not a writable column, so it comes back from the row that was loaded.
assert.deepEqual(fromRow({ id: draft.id, ...row }), draft)

// A published row (frozen snapshots) reads into the same editor shape.
const published = { id: 'b-x', ...row, placements: row.placements.map((p, i) => ({ id: `p${i + 1}`, clueCellPos: p.clueCellPos, path: p.path, snapshot: { clue: p.clue, answer: p.answer, length: p.path.length } })) }
assert.deepEqual(fromRow(published).placements, draft.placements)

// Fork: a published row becomes a draft row with inline text, no ids and no snapshot,
// and opens in the editor with the same clues and answers.
const fork = forkRow(published)
assert.deepEqual(Object.keys(fork).sort(), ['cells', 'cols', 'placements', 'rows', 'title'])
for (const p of fork.placements) assert.deepEqual(Object.keys(p).sort(), ['answer', 'clue', 'clueCellPos', 'path'])
assert.deepEqual(fromRow({ id: 'b-new', ...fork }).placements, fromRow(published).placements)
assert.equal(fork.title, published.title)

console.log('draft-roundtrip: ok')
