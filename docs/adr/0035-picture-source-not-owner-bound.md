# 0035: A picture's file is not bound to its owner's folder

> **Status:** accepted. The `boards.images` column was dropped by migration `0024`.

## Context

A review asked that a picture reference match `<uid>/<uuid>.(webp|jpg)` and sit in the owner's folder, and that its description carry no control or bidi-override characters. Since [0028](0028-picture-definitions.md), pictures live in `clue_bank.image`, and `0021` already enforces the path format, the 100-character limit and the character rule on the description. "Edit a copy" copies another author's snapshot pairs, pictures included, into the forker's bank.

## Decision

- No owner-folder rule on `clue_bank.image`: it would break copying. File names are random UUIDs and the bucket is public, so naming a file one already knows exposes nothing new.
- The old `boards.images` column is unused by the database rules. It is left as it is until the frontend code that still reads it is removed (see `docs/backlog.md`).

## Consequences

- An author can point a clue at any file in `board-images` whose path they know. Takedown deletes the file, not only the board.
- No migration is needed.
