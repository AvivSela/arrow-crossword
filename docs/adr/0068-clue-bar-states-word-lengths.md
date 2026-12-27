# 0068: The clue bar states the word lengths

> **Status:** accepted. Adds to [0008](0008-answers-keep-spaces.md). Written 2026-12-27.

## Context

The board ignores the spaces of a multi-word answer, so a solver could not tell that there was more than one word ([#401](https://github.com/AvivSela/arrow-crossword/issues/401)).

## Decision

- For an answer of two or more words the clue bar shows the letter count of each word after the clue, e.g. `(4, 2)`, and screen readers hear it, also on the answer cells. Single-word answers show nothing.
- The grid is not marked: a break belongs to one word, and the crossing word shares the squares.

## Consequences

- The counts come from the spaces in the published `snapshot.answer`, so a board published without them shows nothing.
- A grid mark for the selected word can still be added later.
