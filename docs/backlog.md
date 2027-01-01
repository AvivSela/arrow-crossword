# Backlog

> **Status:** living list of open checks and future work; not in build order.

## Waiting on you

Code for these is merged; the checks were not recorded as done when this list was made (2026-12-05).

**Legal** (details in [launch](guides/launch.md#legal-review))

- Review the Hebrew and English legal texts, including the account and personal-area changes.
- Decide whether take-downs need a removal reason.

**Wording requests** (proposed 2026-12-11, not applied)

- Privacy text (`legal.he.js`, `legal.en.js`): players can rename themselves, but it says the session name is a random number. Proposed start of the item, the rest unchanged; bump `updated`.
  - he: `שם בפגישה: מספר שנבחר אוטומטית לכל משתתף, ואפשר להחליף אותו בשם לבחירתכם, שמשתתפים אחרים רואים.`
  - en: `Session name: a number picked automatically for each participant, which you can change to a name of your choice that other participants see.`
- Home page (#456), owner to do: set `FEATURED_BOARD_ID` to a listed Hebrew board other than `board-4` (empty means the first one `/play` lists, which may be the English `board-1`); confirm "free, no ads" and the Supabase plan's realtime connection cap (`TODO(owner)` in `he.js`); set `WHATSAPP_NUMBER` and `SHOW_GIFT` if personal crosswords are offered.
- Home page: the app still says "תשבץ" outside the home page, its meta tags and FAQ (mostly `he.js`, also the legal and author texts). Decide whether to rename.

**Live checks**

- Home page (#456): on real phones, type in the demo board with the keyboard open and check the page does not jump; read it with a screen reader, in Hebrew; start a game with each button against the live project.
- Home page (#454): once the domain and name are set, send the address in WhatsApp and check the preview.
- Picture upload messages (#244; tests use assumed Storage replies): on the live site, upload with no connection and with a rejected session, and check that each shows its own message, the second with the sign-in button.
- Session limits: check that the `expire-idle-sessions` job has succeeded ([operator queries](guides/database-changes.md#operator-queries)).
- Admin: list a board and see it on `/play`; take it down and see its page not-found.
- Draft editor (unverified observation): with a stubbed draft, the `beforeunload` guard was active 4 s after load while the status read saved and no `PATCH` had been sent. Likely the stub: clue text without a `clueId` counts as unsaved (`hasPendingText`). Confirm with a stubbed draft whose clues have ids.
- Personal area: redirect URLs cover production and `localhost` with `/**`; a real Google round trip from `/me/boards` and `/me/clues` returns to the same page; create, publish and copy a board; an old `/author` bookmark lands on "My boards"; review the changed Hebrew texts.
- Accounts (recommended): rehearse [account deletion](guides/account-deletion.md) with a throwaway account.
- Confirm every expected comment in `supabase/tests/rls-check.sql` for the publish block.
- Claim the legacy boards, if not done: `update boards set owner_id = '<your-auth-uid>' where id in ('board-1','board-2','board-3');` then check they show in "My boards" and can be copied, and that a removed board no longer loads signed out.

**Real devices**

- Home page demo board on a real Android phone (Gboard) and a real iPhone, after the solver's cursor code was split: type, delete, and move to another word in the middle of one. Only emulated so far.
- Board files (ADR 0059), untried on any phone: on an iPhone and an Android phone, export and import a board with a Hebrew title, and check that the file keeps its name and `.ipuz` extension.
- Board files (ADR 0059), not tested in the production checks (#259): choose a file in the native file dialog by keyboard only, and do a whole import with a screen reader (e.g. Orca), in Hebrew.
- Clue picker in the editor on iOS Safari and Android Chrome: the keyboard does not hide the list; scrolling it does not pick or blur. With a screen reader in Hebrew: the count and the active option are announced, and marked crossing letters don't break up how an answer is read. Review the new Hebrew texts, including the crossing and "used" ones.
- Clue picker sheet on iOS Safari and Android Chrome: with the keyboard open the search box and list stay usable; closing it returns to the right place; the undo toast does not hide anything needed. Review the Hebrew of the option counts, the toast and the sheet.
- Clue picker save timing on iOS Safari ([ADR 0023](adr/0023-save-on-leaving-the-picker.md)): after typing in a field, tapping "Choose from bank", or blank space in the picker, saves nothing.
- Solver on iOS Safari and Android Chrome with the keyboard open, portrait and landscape: the cursor cell and clue bar stay visible, the taller bar (with Check and Reveal, #176) leaves enough grid, and the reveal confirmation under it is reachable.
- Solver on a real iPhone held sideways with the keyboard open (#374, simulated only): the clue bar drops its padding and the cursor square is visible at every zoom level (at large zoom the letter stays whole); typing a Latin letter shows the warning over the bar.
- Solver zoom and rotation on a phone (#248; tested only by resizing the window): with a square selected, use the zoom buttons and turn the phone both ways, keyboard open and closed. The square stays visible; after scrolling it away by hand, neither action pulls the view back.
- Answer field language (#350): on an English-language page on Android and iOS, the keyboard offered in the game is the same as before, and a screen reader reads the field's label with an English voice.
- Solver square announcement with a screen reader in Hebrew and English: moving and typing say the square, a single Hebrew letter is pronounced properly, and moving to another word still reads its clue.
- Typing with a composing keyboard (#247; automated tests use Chromium's emulation): on Android with SwiftKey, and on iOS Safari, type and delete letters, also with a tapped suggestion and swipe typing, and move to another word in the middle of one.
- Pinch to zoom on both: browser page zoom doesn't interfere; no lasting blur (Safari, Firefox).
- The 44px and 64px zoom levels and the scroll margin feel right.
- Solver save retry: type offline and reconnect (letters saved, warning gone); the close prompt with a letter unsaved (iOS Safari often shows none; a background-killed tab gets none); reload or kill the tab with a letter unsaved, then reopen the game (the letter comes back and is saved); leave and return while offline.
- Editor unsaved edits on a real iPhone (#404): type, then switch apps or close the tab inside the autosave delay; reopen and check that the edit is in the row (saved as the page was hidden) or offered for restore, with no false conflict.
- Solver notices: `.sv-notice` layout; the pending-cell corner at 320px; dismissing a notice by keyboard on a solved board drops focus; a tap on Dismiss may open the phone keyboard.
- Writer lifecycle (follows ADR 0019 as written): a writer with an unread notice is never disposed, and the close prompt stays after leaving the page while a letter is unsaved.

## Solver

- **Clue context menu** (right-click, long-press) on one placement: reveal letter or word, check word, clear word (skip or warn on crossing cells)
- Clear this word
- Cursors and per-letter attribution (needs `filled_cells` values to carry the `clientId`)
- Pencil mode: "ink all pencil letters"; a private per-player pencil layer
- Word-at-a-time input; progress per clue ("3 of 7")
- A "reconnecting" indicator
- **Solver writes, SQL:** `set_cell_if(session, key, letter, expected_pen, expected_pencil)` and a pencil twin (one `update` whose `where` also matches the expected values; returns `applied`, `conflict` or `completed`); closes a friend writing between our read and write, and a first write silently ignored on a completed session. A per-cell version map (schema change) would close change-and-revert. `mark_completed_if(session, revision)` closes a stamp on a board a friend just erased from. Run by hand before the frontend that calls them.
- "Retry" on the page-load error still reloads (React keeps a failed import): reached from the game with letters unsaved, the reload restores them unless storage is blocked or full (ADR 0062)
- Known limits of the writer ([ADR 0019](adr/0019-solver-writes-queued-in-the-tab.md)): a session read that started before our newest letter was saved, and holds a friend's newer change, hides that letter until the next read; a retry read that beats a friend's broadcast lets our re-applied letter cover theirs until a repeat read, and a waiting mark may land on it; a permanently rejected `mark_completed` stays stopped (a re-solved board is not stamped, no warning); a retried check clear can erase a friend's newer mark; a timed-out request delivered late can land after a newer one; with realtime down, a first write ignored because a friend completed the session looks saved until the next rejoin; a stamp with an open dialog and a repeat read that keeps failing shows no warning
- Accepted costs of the writer: a `get_session` for every broadcast in every open tab (ADR 0040), and an extra one when it arrives while our write is out; reads are chained, so the solved dialog and stamp wait until our writes pause; a retry round can wait up to 30 s; the rejoin reads the session twice when writes are unsaved
- Known skipped writer findings: a pencil letter behind an erase is silently ignored if a friend pens the cell; a failed pencil write may drop a mark with `checkFailed`; an extra `checkFailed` after a superseded check

## Solver layout

- Clue list or side panel on large screens
- Landscape phone layout
- "Zoom to the active word" level
- Other players' cursors on the overview map
- Double-tap to zoom needs a different gesture: re-tapping a cell flips the word direction

## Sessions and sharing

- A tab that stays connected while its session expires learns of it only on the next rejoin or reload; until then its writes look saved
- **Shared clue focus:** the partner's cell is shown (ADR 0058); tinting the whole path of their clue in their colour, without hiding letters, is not.
- "N people here", or a collapsed roster on narrow phones
- Suggest the last custom name; reserve names while offline; tell same-browser tabs apart
- `/my-sessions` via `localStorage`; "solved" and "in progress" lists for accounts
- Short share URLs (`/s/:sessionId`)

## Picture clues

- Live check of the editor's picture upload (Safari too, which encodes JPEG): upload, publish, solve, copy
- Enlarge a picture on small screens
- Live check of a take-down: upload a throwaway picture, open its address, delete it, and check that the address stops serving it
- Review the privacy and terms wording for uploads, Hebrew and English

## Authoring and data model

- Editor: move a clue together with its path, or reorder clues, without redrawing
- Draw a straight path in one click
- Validation enforced on write, server-side
- Candidate validator rules: open cells on no path, a path visiting a cell twice, duplicate answers on one board, the answer appearing in its clue
- Dual intersection: a warning, an opt-in flag or an error ([data model](data-model.md#validation-rules))
- Clue metadata (tags, difficulty, category, dialect); several phrasings per answer
- Multi-language support
- Which boards use a clue
- Editor code: `ClueForm` keeps its 40 props after the split, which is why `BoardEditor` is capped at 200 lines, not 150
- Lint: the global size caps in `eslint.config.js` can drop now that the editor and solver splits are in; measure the worst cases first

## Moderation

- Author-visible removal reason, restore button, history tab
- Grid preview, paging, catalog ordering and featuring
- If needed: database-enforced two-factor sign-in, blocking users, blocking session writes on removed boards, notifications, stats, managing moderators in the page

## Public pages

- English version at `/en` with `hreflang`
- Prerendering, if more pages need search or previews
- Hero video, press kit, real testimonials once there are any

## Hosting

- A custom domain: redirects `http` to `https`, and allows turning Network Error Logging off.
- Preview deploys: a staging Worker on the development Supabase project.
- Remove the `ws` override in `package.json` once the pinned Wrangler brings `ws` 8.23.4 or later by itself.

## Tests

- `e2e/navigation.spec.js`, the late "Start" test: it ends with a fixed 200 ms wait and failed twice in CI on a stale base. If it fails again, replace the wait with a real signal.

## Accessibility

- Editor on real phones (#383): with the keyboard open, check that there is room for the path and the focused clue field. If not, dock the two fields themselves (needs an ADR, see 0072).

- Solver grid (#196): check with a real screen reader (NVDA, VoiceOver; Hebrew) that rows, cells and the live line read well together, and whether `aria-activedescendant` on the hidden input would help (see ADR 0056).
