# A1 (agent): New rules in `validateBoard.js`

Design: §4.2. Depends on: none.

## Context to read

`src/validateBoard.js`, `src/boardRender.js` (`normalizeLetter`, `MAX_CLUES_PER_CELL`), `validate-board.mjs`, `src/pages/AuthorPage.jsx` (it hardcodes `MAX_SIZE = 15`), CLAUDE.md "Validation".

## Change

1. Export `MAX_SIZE = 15` from `src/boardRender.js`; make `AuthorPage.jsx` import it instead of its own constant.
2. In `validateBoard`, add (all in the existing `errors` shape `{ rule, placementId, message }`):
   - `structure`: rows or cols greater than `MAX_SIZE`; placements array longer than 150.
   - `clue-text`: `snapshot.clue` must be a string of 1-200 characters (after trim) with no control characters (`\u0001-\u001F`) and no bidi-override characters (`‪-‮`, `⁦-⁩`).
   - `answer-charset`: `snapshot.answer` must match `^[א-ת]{1,30}$`. On failure skip the later length and crossing checks for that placement, as the existing `snapshot` rule does.
   Place `clue-text` and `answer-charset` after the `snapshot` presence check and before `length-match`.
3. `validate-board.mjs`: add `--legacy`, which drops errors with rule `answer-charset` (so `board-1`, the English "APPLE" board, still validates).
4. Add `scripts/validate-fixtures.mjs`: builds small boards in memory and asserts, for each new rule, one passing and one failing case, plus the existing rules still pass on a known-good board. Exit non-zero on any failed assertion. Do not add a test framework.
5. Update CLAUDE.md "Validation" with the new rules and `--legacy`.

## Acceptance criteria

- `node scripts/validate-fixtures.mjs` exits 0 and prints one line per assertion.
- `node validate-board.mjs add_board_2_4x4.sql add_board_3_two_clue_cell.sql` still exits 0 (these boards must stay valid under the new rules; if a legacy board legitimately fails a new rule, stop and report).
- `npm run build` succeeds.

## Out of scope

SQL validator, bank rules (`clueId`), any change to rendering.
