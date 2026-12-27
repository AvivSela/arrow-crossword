# 0070. The bank takes a typed clue once it fits, and a correction archives the attempt

> **Status:** accepted. Supersedes in part [0023](0023-save-on-leaving-the-picker.md) (when a typed pair is saved). Adds to [0003](0003-immutable-clue-answers.md).

- **Context:** Every valid pair was saved on leaving the fields, so a half-written answer, or one typed before its path was drawn, filled the bank with attempts, and each correction added another.
- **Decision:** A typed pair is saved only when its answer fills the path and agrees with the crossing letters. A pending clue that comes to fit is saved as soon as it is not the one being edited. When a commit or a pick replaces an entry that this editor session inserted, and no placement holds it, the editor archives it; undo restores it. Entries from before the session are never archived, and nothing is deleted.
- **Consequences:** A clue that does not fit yet is kept only in this browser. Replaced attempts stay under archived clues in "My clues". An attempt replaced in a later session, or after the editor closed, stays active.
