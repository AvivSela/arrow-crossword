# 0044: Publishing checks picture positions

> **Status:** accepted. Written 2026-12-13. Supersedes the "picture rules are F11" line of [0039](0039-server-validates-board-structure.md); the rest of 0039 stands.

## Context

0039 checks the structure of a board on publish, but not where its pictures lie, and the game page needs sound picture positions to render.

## Decision

- `board_structure_errors` (migration `0030`) applies the picture rules of `src/validateBoard.js` that concern position: `image-bounds`, `image-block`, `image-overlap`, `image-path`, `image-clue-cell`, `image-clue`, and at most 6 pictures.
- The shared cases in `src/__fixtures__/boardCases.js` cover them.
- The file name and description of a picture stay with the clue bank constraints.
- The renderer reads only `r` and `c` from `pictureAt`.

## Consequences

- As in 0039, the JavaScript and SQL rules change together.
- Boards published earlier are not re-checked by the function. The migration lists the ones that fail.
