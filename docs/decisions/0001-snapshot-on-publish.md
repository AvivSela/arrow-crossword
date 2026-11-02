# 0001. Freeze clue/answer into a snapshot on publish

- **Status:** accepted
- **Context:** Drafts reference the author's clue bank by `clueId`, and bank text can be edited. Solvers must never see a board change under them.
- **Decision:** `publish_board` copies `{clue, answer, length}` into `placement.snapshot`. Editor and solver read only the snapshot once published.
- **Consequences:** Bank edits never alter published boards. A published typo is fixed by the owner with `refresh_snapshot` (text only; refused on answer mismatch). See `docs/specs/board-design-spec.md`, `docs/architecture/implementation-notes.md`.
