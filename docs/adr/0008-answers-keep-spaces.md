# 0008. Answers keep their spaces; the board ignores them

> **Status:** accepted. Added to by [0068](0068-clue-bar-states-word-lengths.md).

- **Context:** Multi-word answers (e.g. `רשלנות רפואית`) were rejected by the clue bank, while the editor's letter counter ignored the space, so a clue looked valid and silently never saved. Authors want to see the word breaks.
- **Decision:** A bank answer, and the published `snapshot.answer`, may contain single spaces between words. `length` and the 30-letter limit count letters only. Everything that maps an answer onto cells reads it through `answerLetters` (`src/boardRender.js`). Migration `0012_answer_spaces.sql`.
- **Consequences:** Solvers see no space on the board. The editor, the clue bank and forks keep it. Two answers that differ only in spacing are different bank entries (answers are immutable, [0003](0003-immutable-clue-answers.md)). Code that spreads `snapshot.answer` directly is a bug.
