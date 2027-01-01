// @ts-check
// The board visitors can type in on the home page: board-4 (supabase/boards/add_board_4_6x6.sql), held here so that
// the home page reads no board and writes nothing. demoPuzzle.test.js keeps the two the same.
/** @type {import('../types.js').Cell} */
const open = { role: 'open' }
// No block cells: the ones no word uses are drawn with lines, as on a board made in the editor.
const cells = Array.from({ length: 6 }, () => Array(6).fill(open))

/** @param {number} r @param {number} c */
const at = (r, c) => ({ r, c })
/**
 * @param {string} id @param {import('../types.js').Pos} clueCellPos @param {import('../types.js').Pos[]} path
 * @param {string} clue @param {string} answer
 */
const word = (id, clueCellPos, path, clue, answer) => ({
  id,
  clueCellPos,
  path,
  snapshot: { clue, answer, length: answer.length },
})

export const DEMO_BOARD = {
  rows: 6,
  cols: 6,
  cells,
  placements: [
    word('p1', at(1, 2), [at(1, 3), at(1, 4), at(1, 5)], 'בן הנכד', 'נינ'),
    word('p2', at(1, 1), [at(2, 1), at(2, 2), at(2, 3), at(2, 4), at(2, 5)], 'מלכת הפופ', 'מדונה'),
    word('p3', at(3, 1), [at(3, 2), at(3, 3), at(3, 4)], 'נמצא מעל הצוואר', 'ראש'),
    word(
      'p4',
      at(5, 0),
      [at(4, 0), at(4, 1), at(4, 2), at(4, 3), at(4, 4), at(4, 5)],
      'נברשות ואהילים, למשל',
      'מנורות'
    ),
    word('p5', at(5, 0), [at(5, 1), at(5, 2)], 'אומה', 'עמ'),
    word('p6', at(5, 3), [at(5, 4), at(5, 5)], 'צד, היבט', 'פנ'),
    word('p7', at(2, 0), [at(3, 0), at(4, 0)], 'מי שילדה', 'אמ'),
    word('p8', at(3, 1), [at(4, 1), at(5, 1)], 'זז', 'נע'),
    word('p9', at(1, 2), [at(2, 2), at(3, 2), at(4, 2), at(5, 2)], 'מול הצפון', 'דרומ'),
    word('p10', at(0, 2), [at(0, 3), at(1, 3), at(2, 3), at(3, 3), at(4, 3)], 'החודש הראשון', 'ינואר'),
    word('p11', at(0, 4), [at(1, 4), at(2, 4), at(3, 4), at(4, 4), at(5, 4)], 'עוף לילה חכם', 'ינשופ'),
    word('p12', at(0, 4), [at(0, 5), at(1, 5), at(2, 5)], 'צומח על הגדה', 'קנה'),
    word('p13', at(3, 5), [at(4, 5), at(5, 5)], 'יללן ממשפחת הכלביים', 'תנ'),
  ],
}
