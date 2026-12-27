# 0068. The editor has one undo, for every edit that is easy to make by mistake

> **Status:** accepted. Supersedes in part [0022](0022-picker-slots-undo-sheet.md) (one level of undo, for picks only).

- **Context:** "Delete clue" removed a filled clue, with its path and picture, at once and for good. A stray tap that adds a clue, and a move that changes or clears a path, are as easy to make by mistake.
- **Decision:** Undo, not a confirmation. The editor holds one offer at a time, shown in the toast of 0022: for a pick, a deleted clue, a clue added by a tap, or a moved clue. A new one replaces the last, there is no timer, and resizing or replacing the draft from outside ends it. An offer stands only while taking it back still does what it says:
  - a pick: while the clue holds the picked entry; typing in it ends the offer.
  - a delete: the whole placement returns to its place in the list, only while nothing new is in its way (a block, a clue, a path, a picture, the two-clue and picture limits). What was already wrong when it was deleted does not count.
  - an added clue: while that clue is untouched.
  - a move: restores the clue cell, path and picture position only; it ends once any of the three changes, and the old cells must pass the check of a delete.
- **Consequences:** An earlier edit cannot be undone once another is offered, and nothing is kept across a reload. Autosave saves the delete and then the undo. Deletes moved focus to the clue's cell; they now move it to the Undo button.
