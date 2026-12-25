# 0037: A listed board leaves the list when its text changes

> **Status:** accepted. Supersedes in part [0012](0012-published-board-text-editable.md) (`listed` is unchanged by a text change).

**Context.** `set_board_text` and `refresh_snapshot` cleared `reviewed_at` but left `listed = true`, so a changed title, description or clue was in the public catalog until a moderator looked.

**Decision.**
- When `set_board_text` changes the title or description, or `refresh_snapshot` changes a clue, the board gets `reviewed_at = null` and `listed = false` (migration `0025`).
- Unchanged values change nothing, so saving the same text never unlists.
- The board appears in the moderation queue; a moderator lists it again with `admin_moderate('list')`.
- The author sees this in the text form and on the clue refresh button (Hebrew and English).

**Consequences.** Unreviewed text is never listed. The board stays reachable by its link, as any unlisted board. An author who fixes a typo waits for a moderator to list the board again. Re-running `0009`, `0015` or `0016` restores the old bodies: re-run `0025` after.
