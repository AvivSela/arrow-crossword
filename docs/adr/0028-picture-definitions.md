# 0028: A clue's definition is text or a picture

> **Status:** accepted. Added to by [0053](0053-moderators-manage-pictures.md) (moderators can delete pictures). Supersedes 0025 and 0026 (retired).

## Context

0025 and 0026 (retired) kept pictures in `boards.images`, added in their own editor mode, with a placeholder clue text in the bank. A picture should be part of a clue, and reusable like one.

## Decision

- A clue bank entry has an answer and one definition: a text (`clue`), or a picture (`image`, a file in the `board-images` bucket) for which `clue` is an optional description.
- A picture clue's placement has `pictureAt`, the top-left cell of its 2x2 picture. Its clue cell is one of the four; the answer may start beside any of them. The snapshot carries `image`.
- In the editor a clue's definition is switched between text and picture. There is no separate picture mode.
- Like the answer, a bank entry's picture cannot change. Authors only add files, in their own folder; moderators can delete ([0053](0053-moderators-manage-pictures.md)).

## Consequences

- Needs migration `0021`: the bank column, its rules and `publish_board`. It refuses to run while a board has `boards.images`, which is no longer read; the column can be dropped later.
- A picture can be reused on other boards from the clue picker.
- A picture clue has one answer by construction.
