// Crossing clashes as the editor shows them: on the grid, in the validation list and under the answer field.
// Pure.

const clueText = (p) => (typeof p?.snapshot?.clue === 'string' ? p.snapshot.clue.trim() : '')

// A clue as authors are told about it: by number and text, never by placement id.
export const clueName = (issues, placements, i) => issues.clue(i + 1, clueText(placements[i]))

// A validateBoard issue as a clash, else null: the cell, and both sides (the issue's own clue first), each with the
// clue's index, its letter and that letter's position in its answer.
export function clashOf(issue, placements) {
  if (!issue.crossing) return null
  const { cell, letter, otherId, otherLetter } = issue.crossing
  const side = (id, letter) => {
    // Compared as text: an imported board's ids need not be strings, and `otherId` is.
    const index = placements.findIndex((p, j) => String(p?.id ?? `#${j}`) === String(id))
    const at = placements[index].path.findIndex((q) => q.r === cell.r && q.c === cell.c) + 1
    return { index, letter, at }
  }
  return { cell, sides: [side(issue.placementId, letter), side(otherId, otherLetter)] }
}

// The clash in words, from one side's clue.
export function clashText(issues, placements, mine, theirs) {
  const other = clueName(issues, placements, theirs.index)
  return issues.rules['crossing-agreement']({ at: mine.at, letter: mine.letter, other, otherLetter: theirs.letter })
}
