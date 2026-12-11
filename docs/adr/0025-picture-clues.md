# 0025: Picture clues are board geometry

Several answers per picture, each with a typed question, is superseded by [0026](0026-one-answer-per-picture.md); the rest stands.

## Context

Some arrow crosswords use a picture, over a 2×2 block, as the clue. One picture can start several answers.

## Decision

- `boards.images` holds `{r, c, src, alt?}`: the picture's top-left cell (logical, as in [0005](0005-logical-coordinates-rtl.md)) and a file name in the `board-images` bucket, never a URL.
- An answer from a picture is an ordinary placement whose `clueCellPos` is one of the four cells under it. Its bank clue is the question; the arrow is derived from the path ([0002](0002-derive-direction-and-roles.md)).
- The bucket is public and has no update or delete policy: authors only add files, in their own folder.

## Consequences

- Placements, snapshots, `publish_board` and session writes are unchanged.
- A published board's pictures cannot change: the row is only writable as a draft and the files not at all.
- Copies of a board share its files.
- Unused files stay in the bucket until removed in the dashboard, which a taken-down picture also needs.
