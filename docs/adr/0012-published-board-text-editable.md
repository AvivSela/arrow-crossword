# 0012: A published board's title and description stay editable

> **Status:** accepted (implemented). Superseded in part by [0037](0037-unlist-on-text-change.md) (`listed` is unchanged by a text change). Adds to [0016](0016-thin-server-authoring.md) (title and description edits).

**Context.** Boards gain an optional short description. Publishing froze the whole board, so a typo in a title, or adding a description to an already published board, meant publishing a copy: a new link, and the likes and sessions stay on the old board.

**Decision.**
- `boards.description`: one line, at most 300 characters, empty by default (migration `0016`).
- The grid and clues stay frozen. The owner of a published board can change its title and description through `set_board_text`; there is no direct update.
- A change clears `reviewed_at`, so the board returns to the moderation queue. `listed` is unchanged, as with `refresh_snapshot`.

**Consequences.** A listed board can show new text in the catalog and on its page before a moderator sees it ([architecture](../architecture.md#catalog-moderation)). Moderators see the title and description as they are now; the log keeps the title at the time of each decision, not the description.
