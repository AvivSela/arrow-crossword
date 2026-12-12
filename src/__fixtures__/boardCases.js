// Structural board cases shared by validateBoard (src/validateBoardCases.test.js) and the SQL check
// board_structure_errors (supabase/tests/board-structure-check.sql, written by scripts/gen-board-cases-sql.mjs).
// `rules` is the exact set of rule names both must report; every text is valid, so only structure fires.

const pos = (r, c) => ({ r, c })
const placement = (over = {}) => ({
  id: 'p1',
  clueCellPos: pos(0, 0),
  path: [pos(0, 1), pos(0, 2), pos(0, 3)],
  snapshot: { clue: 'רמז', answer: 'שמש', length: 3 },
  ...over,
})
const board = ({ rows = 2, cols = 4, blocks = [], placements = [placement()], cells } = {}) => ({
  rows,
  cols,
  cells:
    cells ??
    Array.from({ length: rows }, (_, r) =>
      Array.from({ length: cols }, (_, c) => ({
        role: blocks.some(([br, bc]) => br === r && bc === c) ? 'block' : 'open',
      }))
    ),
  placements,
})
const snap = (answer) => ({ clue: 'רמז', answer, length: answer.replace(/ /g, '').length })

/** @type {{ name: string, board: any, rules: string[] }[]} */
export const boardCases = [
  { name: 'a sound board', board: board(), rules: [] },
  {
    name: 'a crossing that agrees',
    board: board({
      placements: [
        placement(),
        placement({ id: 'p2', clueCellPos: pos(1, 0), path: [pos(1, 1), pos(0, 1)], snapshot: snap('גש') }),
      ],
    }),
    rules: [],
  },
  { name: 'cells has too few rows', board: board({ cells: [[{ role: 'open' }]] }), rules: ['structure'] },
  {
    name: 'a row of cells has the wrong width',
    board: board({ cells: [Array(4).fill({ role: 'open' }), Array(3).fill({ role: 'open' })] }),
    rules: ['structure'],
  },
  {
    name: 'a cell has an unknown role',
    board: board({
      cells: [Array(4).fill({ role: 'open' }), [{ role: 'open' }, { role: 'x' }, { role: 'open' }, { role: 'open' }]],
    }),
    rules: ['structure'],
  },
  {
    name: 'a path leaves the grid',
    board: board({ placements: [placement({ path: [pos(0, 1), pos(0, 2), pos(0, 4)] })] }),
    rules: ['in-bounds'],
  },
  {
    name: 'a path has a negative cell',
    board: board({ placements: [placement({ path: [pos(0, 1), pos(0, 2), pos(-1, 2)] })] }),
    rules: ['in-bounds'],
  },
  {
    name: 'a clue cell is outside the grid',
    board: board({ placements: [placement({ clueCellPos: pos(5, 0) })] }),
    rules: ['in-bounds'],
  },
  {
    name: 'a path cell is not a pair of integers',
    board: board({ placements: [placement({ path: [pos(0, 1), { r: 0, c: 1.5 }, pos(0, 3)] })] }),
    rules: ['in-bounds'],
  },
  { name: 'a path is empty', board: board({ placements: [placement({ path: [] })] }), rules: ['structure'] },
  {
    name: 'a path crosses a block cell',
    board: board({ blocks: [[0, 2]] }),
    rules: ['blocked-cell'],
  },
  {
    name: 'a clue cell is a block cell',
    board: board({ blocks: [[0, 0]] }),
    rules: ['blocked-cell'],
  },
  {
    name: 'two steps are not adjacent',
    board: board({ cols: 5, placements: [placement({ path: [pos(0, 1), pos(0, 3), pos(0, 4)] })] }),
    rules: ['adjacency'],
  },
  {
    name: 'a diagonal step',
    board: board({ placements: [placement({ path: [pos(0, 1), pos(1, 2), pos(1, 3)] })] }),
    rules: ['adjacency'],
  },
  {
    name: 'the clue cell is not next to the path start',
    board: board({ placements: [placement({ clueCellPos: pos(1, 0), path: [pos(0, 2), pos(0, 3), pos(1, 3)] })] }),
    rules: ['adjacency'],
  },
  {
    name: 'the answer is shorter than the path',
    board: board({ placements: [placement({ snapshot: snap('של') })] }),
    rules: ['length-match'],
  },
  {
    name: 'the answer has two words and the right letters',
    board: board({ placements: [placement({ snapshot: snap('א ב'), path: [pos(0, 1), pos(0, 2)] })] }),
    rules: [],
  },
  {
    name: 'two answers disagree on a shared cell',
    board: board({
      placements: [
        placement(),
        placement({ id: 'p2', clueCellPos: pos(1, 0), path: [pos(1, 1), pos(0, 1)], snapshot: snap('גג') }),
      ],
    }),
    rules: ['crossing-agreement'],
  },
  {
    name: 'a clue cell lies on another answer',
    board: board({
      placements: [
        placement(),
        placement({ id: 'p2', clueCellPos: pos(0, 2), path: [pos(1, 2), pos(1, 3)], snapshot: snap('גד') }),
      ],
    }),
    rules: ['clue-in-path'],
  },
  {
    name: 'two clues in one cell',
    board: board({
      placements: [
        placement(),
        placement({ id: 'p2', path: [pos(1, 0), pos(1, 1), pos(1, 2)], snapshot: snap('גדה') }),
      ],
    }),
    rules: [],
  },
  {
    name: 'three clues in one cell',
    board: board({
      placements: [
        placement(),
        placement({ id: 'p2', path: [pos(1, 0), pos(1, 1), pos(1, 2)], snapshot: snap('גדה') }),
        placement({ id: 'p3', path: [pos(0, 1), pos(1, 1), pos(1, 2)], snapshot: snap('שדה') }),
      ],
    }),
    rules: ['clue-cell-capacity'],
  },
]
