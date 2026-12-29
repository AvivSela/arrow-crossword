// The board visitors can type in on the home page: board-4 (supabase/boards/add_board_4_6x6.sql), held here so that
// the home page reads no board and writes nothing. demoPuzzle.test.js keeps the two the same.
const open = { role: 'open' }
const block = { role: 'block' }
const cells = ['bobbbo', 'oooooo', 'bobobo', 'oooooo', 'bobobo', 'oooooo'].map((row) =>
  [...row].map((c) => (c === 'o' ? open : block))
)

const at = (r, c) => ({ r, c })
const word = (id, clueCellPos, path, clue, answer) => ({
  id,
  clueCellPos,
  path,
  snapshot: { clue, answer, length: answer.length },
})
const across = (r) => [1, 2, 3, 4, 5].map((c) => at(r, c))
const down = (c, from = 1) => Array.from({ length: 6 - from }, (_, i) => at(from + i, c))

export const DEMO_BOARD = {
  rows: 6,
  cols: 6,
  cells,
  placements: [
    word('p1', at(1, 0), across(1), 'חנות שכונתית קטנה', 'מכולת'),
    word('p2', at(3, 0), across(3), 'כלי נגינה עם קלידים', 'פסנתר'),
    word('p3', at(5, 0), across(5), 'טבעת או שרשרת', 'תכשיט'),
    word('p4', at(0, 1), down(1), 'מקום בדירה תחת השמיים', 'מרפסת'),
    word('p5', at(0, 5), down(5), 'רשימת המנות במסעדה', 'תפריט'),
    word('p6', at(2, 3), down(3, 3), 'זוחל ארוך בלי רגליים', 'נחש'),
  ],
}
