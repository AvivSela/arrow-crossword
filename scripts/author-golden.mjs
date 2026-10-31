// Golden output for the author editor's pure helpers: prints boardToSql(draft)
// and the validateBoard result for one fixed draft (a two-clue cell and a bent
// path). Compare against scripts/author-golden.expected.txt to prove a refactor
// of the editor UI left the export and validation untouched.
//
//   node scripts/author-golden.mjs | diff - scripts/author-golden.expected.txt

import { boardToSql, toBoardRow } from '../src/boardSql.js'
import { validateBoard } from '../src/validateBoard.js'

const open = { role: 'open' }
const draft = {
  id: 'golden-board',
  title: 'לוח בדיקה',
  rows: 3,
  cols: 4,
  cells: [
    [open, open, open, open],
    [open, open, open, { role: 'block' }],
    [open, open, open, open],
  ],
  placements: [
    // Two clues share the clue cell (0,0): straight right, then bent (down, then right).
    {
      clueCellPos: { r: 0, c: 0 },
      path: [
        { r: 0, c: 1 },
        { r: 0, c: 2 },
        { r: 0, c: 3 },
      ],
      snapshot: { clue: 'מילת ברכה', answer: 'שלום' },
    },
    {
      clueCellPos: { r: 0, c: 0 },
      path: [
        { r: 1, c: 0 },
        { r: 1, c: 1 },
        { r: 1, c: 2 },
      ],
      snapshot: { clue: 'כוכב יום', answer: 'שמש' },
    },
    // Wrong length on purpose, so the validation output is non-trivial.
    {
      clueCellPos: { r: 2, c: 0 },
      path: [
        { r: 2, c: 1 },
        { r: 2, c: 2 },
      ],
      snapshot: { clue: 'חיה', answer: 'חתול' },
    },
  ],
}

console.log(boardToSql(draft))
console.log(JSON.stringify(validateBoard(toBoardRow(draft)), null, 2))
