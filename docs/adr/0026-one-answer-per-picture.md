# 0026: The picture is the clue

Superseded by [0028](0028-picture-definitions.md).

## Context

[0025](0025-picture-clues.md) let one picture start several answers, each with a typed question. The picture was a background, not a clue, and could not be moved.

## Decision

- A picture is a clue: it has exactly one placement, with its clue cell among the four it covers. The answer may start beside any of them.
- The author types only the answer. The placement's clue text is the fixed `תמונה` (`PICTURE_CLUE`), saved to the clue bank like any clue, so `publish_board` is unchanged.
- The picture and its clue are added, moved and removed together.

## Consequences

- `validateBoard` rejects a picture with no answer (`image-unused`) or with two (`image-answers`).
- Bank entries with that text are not offered to text clues.
- The whole picture selects its answer in the solver, and the clue bar shows the fixed text.
- No SQL change.
