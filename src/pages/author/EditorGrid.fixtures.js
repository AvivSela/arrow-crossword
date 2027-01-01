// The board of the EditorGrid.*.test.jsx files: every kind of cell.

import { clue, makeDraft, path, text } from './BoardEditor.harness'

export { clue, makeDraft, path, text }

// 0: a text clue with its answer to the left as seen. 1: a picture whose answer starts beside it. 2, 3: two clues in
// one cell. 4: a clue with no path.
export const board = () =>
  makeDraft(
    [
      clue(0, 0, { path: path([0, 1], [0, 2], [0, 3]), snapshot: text('שאלה', 'ש ם') }),
      clue(2, 1, {
        pictureAt: { r: 1, c: 0 },
        path: path([2, 2], [2, 3]),
        snapshot: { image: 'cat.png', clue: '', answer: 'אx' },
      }),
      clue(3, 2, { path: path([4, 2]), snapshot: text('למטה', '') }),
      clue(3, 2, { path: path([3, 3], [3, 4]), snapshot: text('', '') }),
      clue(4, 0, { snapshot: text('', '') }),
    ],
    { blocks: ['0-4'] }
  )
