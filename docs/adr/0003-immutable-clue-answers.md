# 0003. Clue answers are immutable; clues are archived, not deleted

> **Status:** accepted. Superseded in part by [0011](0011-one-personal-area.md) (clue text is edited on `/author/clues`). Added to by [0070](0070-save-clues-that-fit.md) (the editor archives replaced attempts). Added to by [0078](0078-removed-clues-keep-their-answer.md) (a picture take-down deletes entries; their answers are kept).

- **Context:** One bank entry can be used by many boards and drafts; changing its answer would silently break every crossing.
- **Decision:** The DB rejects changing a clue's answer (a different answer is a new entry). Text is editable only on `/author/clues` (history: `/me/clues` since [ADR 0011](0011-one-personal-area.md)). Clues get `archived_at`, never deleted. Committing in the editor is find-or-create on `(owner_id, clue, answer)`; editing a linked clue's text there relinks instead of mutating the bank row.
- **Consequences:** Drafts always resolve. Archived clues still resolve but are hidden from the picker.
