// Asserts the editor draft <-> boards row mapping in src/boardDrafts.js is lossless,
// using a fixture with inline text and a two-clue cell. No test framework.
//
//   node scripts/draft-roundtrip.mjs

import { strict as assert } from 'node:assert'
import { forkRow, fromRow, toRow } from '../src/boardDrafts.js'
import { pairKey } from '../src/clueBankRules.js'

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

// Fork (B5): a published row becomes a draft row whose placements are { clueCellPos, path, clueId },
// with ids from the forker's bank (pair -> id); no ids, snapshot or inline text carry over.
const idByPair = new Map([
  [pairKey({ clue: 'מילת ברכה', answer: 'שלום' }), 'f-1'],
  [pairKey({ clue: 'כוכב יום', answer: 'שמש' }), 'f-2'],
  [pairKey({ clue: '', answer: '' }), 'f-3'],
])
const fork = forkRow(published, idByPair)
assert.deepEqual(Object.keys(fork).sort(), ['cells', 'cols', 'placements', 'rows', 'title'])
for (const p of fork.placements) assert.deepEqual(Object.keys(p).sort(), ['clueCellPos', 'clueId', 'path'])
assert.deepEqual(fork.placements.map((p) => p.clueId), ['f-1', 'f-2', 'f-3'])
assert.equal(fork.title, published.title)
// It opens in the editor with the same clues and answers once the bank holds those ids.
const forkBank = new Map([
  ['f-1', { clue: 'מילת ברכה', answer: 'שלום' }],
  ['f-2', { clue: 'כוכב יום', answer: 'שמש' }],
  ['f-3', { clue: '', answer: '' }],
])
assert.deepEqual(fromRow({ id: 'b-new', ...fork }, forkBank).placements.map((p) => p.snapshot), fromRow(published).placements.map((p) => p.snapshot))
// A pair the caller forgot to create is a bug, not a silent blank.
assert.throws(() => forkRow(published, new Map()), /no clue bank id/)
// Source with no placements forks to an empty draft.
assert.deepEqual(forkRow({ ...published, placements: [] }, new Map()).placements, [])

// --- clueId (B4) ---
const bank = new Map([
  ['c-1', { clue: 'מילת ברכה', answer: 'שלום' }],
  ['c-2', { clue: 'כוכב יום', answer: 'שמש' }],
])
const linked = {
  ...draft,
  placements: [
    { ...draft.placements[0], clueId: 'c-1' },
    { ...draft.placements[1], clueId: 'c-2' },
    draft.placements[2], // pending: still inline
  ],
}

// AC4: a linked placement is written as exactly { clueCellPos, path, clueId }; a pending one stays inline.
const linkedRow = toRow(linked)
assert.deepEqual(Object.keys(linkedRow.placements[0]).sort(), ['clueCellPos', 'clueId', 'path'])
assert.equal(linkedRow.placements[0].clueId, 'c-1')
assert.deepEqual(Object.keys(linkedRow.placements[2]).sort(), ['answer', 'clue', 'clueCellPos', 'path'])

// AC1: stored clueId in the bank -> snapshot filled from the bank, clueId kept.
assert.deepEqual(fromRow({ id: draft.id, ...linkedRow }, bank), linked)

// AC2: stored clueId not in the bank (or no bank) -> blank snapshot, clueId null, no throw.
for (const b of [new Map(), undefined]) {
  const orphan = fromRow({ id: 'b-o', ...linkedRow }, b).placements[0]
  assert.equal(orphan.clueId, null)
  assert.deepEqual(orphan.snapshot, { clue: '', answer: '' })
  assert.deepEqual(orphan.path, linked.placements[0].path)
}

// AC3: a published row that also carries clueId (provenance) still reads its snapshot, not the bank.
const publishedWithId = { id: 'b-p', ...row, placements: published.placements.map((p, i) => ({ ...p, clueId: `c-${i}` })) }
assert.deepEqual(fromRow(publishedWithId, bank).placements, draft.placements)

console.log('draft-roundtrip: ok')
