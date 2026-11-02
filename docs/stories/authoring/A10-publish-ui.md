# A10 (agent): Publish button

Design: §4.6, §3. Depends on: A1, A6 merged; H3 done (check by calling `publish_board` as anon: it must return a permission error, not "function not found").

## Context to read

`src/pages/author/DraftEditorPage.jsx`, `src/validateBoard.js`, `src/pages/BoardLandingPage.jsx`.

## Change

1. In the draft editor add a Publish button, disabled while `validateBoard` has errors, unsaved changes, or a conflict. Before calling, flush any pending autosave and wait for it to finish.
2. Click shows a confirm: "Publishing locks this board; to change it later you fork. It will be unlisted: only people with the link can play." On confirm call `supabase.rpc('publish_board', { p_board_id: id })`.
3. On success navigate to `/b/:id` and show a notice (once) "Published, unlisted. Share this link." with a copy-link button on the landing page or a toast; keep it simple and in the style of `SessionMenu`/`InviteButton`.
4. On RPC error show the server message inline (it is already readable); on "only a draft can be published" reload the board.
5. Published boards open read-only (already from A6) and the Publish button is hidden.
6. Update CLAUDE.md: Data flow bullet for publishing and the "unlisted until you list it" rule, plus the moderation queries pointer to the design doc §5.

## Acceptance criteria

- `npm run build` succeeds.
- Manual (signed in): a valid board publishes and `/b/:id` opens and starts a session from a second anonymous browser; `/` does not list it; the editor URL now opens read-only.
- Manual: with an invalid board, the Publish button is disabled and lists the errors.
- Manual via REST or DevTools as the author: `update boards set status='published'` is denied, and updating the published row's title matches 0 rows. Report any you could not run.

## Out of scope

Unpublish, listing UI, any SQL.
