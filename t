**Drafts** (`src/boardDrafts.js`, `src/pages/author/DraftEditorPage.jsx`, route `/author/:boardId`): an author's draft lives in its `boards` row. 
`toRow(draft)` writes only the grant-allowed columns `title, description, rows, cols, cells, placements`, with each stored placement as `{ clueCellPos, path, clueId }`, or `{ clueCellPos, path }` while the clue is pending (uncommitted text is not on the server; 
it survives a reload only in the `author:draft:${id}` localStorage copy); 
`fromRow(row, bank)` resolves `clueId` through the bank `Map` (`listAllForResolution()`) into the editor's `snapshot: { clue, answer }` shape (an unresolvable id loads blank and the usual clue errors flag it, but is kept, so saving never unlinks it; 
bank reads are paged, past the API row cap; 
legacy inline fields are ignored) and reads published rows' frozen snapshots, so a non-draft opens `readOnly`. 
Publish is blocked until every placement is committed (`clue-uncommitted`; 
a repeated `clueId` is only a `clue-duplicate` warning). 
The clue in the open form and any clue being saved are not listed as that error unless their save failed (`withoutEditing` in `requireClue.js`), though Publish stays disabled for them. 
The id is not a written column, so `fromRow` takes it from the loaded row and the editor shows no id field. 
Autosave debounces 1.5s and does `update(...).eq('id', id).eq('updated_at', loadedAt).select('updated_at')`: zero rows means a conflict, which halts autosave until Reload or Overwrite (Overwrite re-reads `updated_at` first). 
A title with nothing visible (`hasVisibleText`, `clueBankRules.js`) is not sent: the editor says a title is needed. 
A server rejection (`isPermanentWrite`) shows "Save rejected", plus the server's text unless it is a database constraint (`saveRejectedDetail`), and waits for the next edit; 
any other failure (offline, 5xx, an expired token) retries with backoff (2s doubling to 30s, and on `online`). 
After a 401 and until a save is accepted, a warning with a sign-in button replaces the save state; 
signing in redirects back, and the edit is offered from the browser copy. 
Every change is mirrored to `localStorage` `author:draft:${id}` as `{ draft, dirty, base }` (`base` is the `updated_at` the draft was edited from); 
on load, a dirty copy that differs from the server's is offered for restore (the editor is read-only and Publish disabled until Restore or Discard), and saving it over a newer row is a conflict. 
Closing the editor sends unsaved edits once and schedules no retries; 
reopening the board waits for that save. 
The local copy stays dirty while it holds clue text the row cannot. 
One exception to the offer: arriving from an import, the editor applies the copy without asking when its `base` equals the row's `updated_at`. 
The editor does not count it as an unsaved edit, so nothing is written until the author edits; 
the stored copy stays dirty, so after a refresh it is offered for restore. 
A confirmed delete from `/me/boards` removes that board's copy (`clearDraft`; 
a failed delete keeps it). 
Sign-out deletes every local copy (`clearDrafts` in `src/localDrafts.js`, on the `SIGNED_OUT` event; 
the header's Sign out asks first when one is dirty; 
[ADR 0034](adr/0034-clear-drafts-on-sign-out.md)). 
Foreign and signed-out ids are not-found (RLS hides the draft). 
`src/boardDrafts.test.js` guards the mapping. 
New drafts are created from the `/me/boards` list (insert of blank cells, then navigate to `/author/:id`). 
**Fork** ("Edit a copy" in the interface) is client-side (`forkBoard` in `src/pages/author/boardActions.js`): it reads a published board with `select('*')`, inserts `forkRow(row, idByPair)` (pure, in `boardDrafts.js`: same title/description/size/cells, each placement as `{ clueCellPos, path, clueId }`, no ids; 
`forkBoard` first runs a batch find-or-create of the snapshot pairs into the forker's own bank) as a new draft and navigates to `/author/:newId`; 
the original is untouched. 
The button shows on `MyBoardsPage` for published rows (the list is already owner-filtered) and on the read-only editor view only when `row.owner_id` is the signed-in user, next to a "published, listed|unlisted" banner. 
**Publish** (the draft editor, hidden once the row is not a draft): the button is disabled while `validateBoard` has errors, autosave is not `saved` (unsaved, retrying, conflict) or a publish is running. 
The confirm button is disabled while there are errors or a publish is running. 
Click shows an inline confirm ("Publishing locks the grid and clues; 
... 
The title and description stay editable..."); 
confirm runs `flushSave()` (cancels the debounce, waits out an in-flight save, saves again until clean), then `supabase.rpc('publish_board', { p_board_id })`. 
Success navigates to `/b/:id` with router state `{ published: true }`, which `BoardLandingPage` reads once (then clears) to show "Published, unlisted. 
Share this link." with a copy-link button. 
An RPC error shows the server message inline (a refused grid, `invalid board: <rule>: ...`, shows the sentence `publishInvalid` with the numbers of the clues named, not the server's text; 
`publishMessage` in `messages.js`, [ADR 0071](adr/0071-refused-publish-names-clues.md)); 
"only a draft can be published" reloads the board instead. 
Published boards are **unlisted until you list them**: `publish_board` sets `listed = false`, and moderators list or take them down on `/admin` (see "Catalog moderation" below). 
Quota failures are recognised by `isBoardLimit` (`src/supabaseErrors.js`) and worded by the author copy (`insertMessage` in `src/pages/author/messages.js`), shared with the New board form. 
Legacy `board-1..3` are ownerless, so they can't be forked until they are claimed ([backlog](backlog.md)).¶
