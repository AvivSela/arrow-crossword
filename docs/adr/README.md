# Decision records (ADRs)

Short records of *why* a decision was made, so nobody (human or agent) re-litigates it. One file per decision, numbered, never rewritten: to change a decision, add a new ADR and mark the old one `Superseded by`. An ADR superseded in full, and cited nowhere outside this folder, may be deleted and listed as retired; partly superseded ones stay.

Format: Status, Context, Decision, Consequences. Keep each under a page. File names are `NNNN-title.md`.

The status is one line under the title: `> **Status:** accepted. Superseded in part by [NNNN](file) (the rule that no longer holds).` Two relations only, each written on both records:

- **Supersedes / Superseded by** (`in part` or in full): the older rule no longer holds.
- **Adds to / Added to by**: the older rule still holds.

A new ADR lists what it supersedes or adds to, and marks the older records in the same PR. `src/adrDocs.test.js` checks the status lines, the index, the links and the ADRs cited from code.

## Boards and publishing

| ADR | Decision | Status |
| --- | --- | --- |
| [0001](0001-snapshot-on-publish.md) | Freeze clue/answer into a snapshot on publish | accepted |
| [0002](0002-derive-direction-and-roles.md) | Derive arrows and cell roles; never store them | accepted |
| [0004](0004-sql-applied-by-hand.md) | Schema and board SQL is applied by hand in the Supabase editor | accepted |
| [0005](0005-logical-coordinates-rtl.md) | Store logical coordinates; mirror for RTL at render time | accepted |
| [0008](0008-answers-keep-spaces.md) | Answers keep their spaces; only letters fill cells | accepted; added to by 0068 |
| [0016](0016-thin-server-authoring.md) | Open authoring on a thin server: unlisted by default, publish locks, change by copy | accepted; superseded in part by 0036, 0039; added to by 0010, 0012 |
| [0039](0039-server-validates-board-structure.md) | The server checks board structure when a board is published | accepted; superseded in part by 0044, 0071; supersedes in part 0016 |
| [0044](0044-server-checks-picture-positions.md) | Publishing checks picture positions | accepted; supersedes in part 0039 |
| [0052](0052-answer-path-bends-once-at-start.md) | An answer path turns at most once, right after its first cell | accepted |
| [0059](0059-ipuz-export-import.md) | Boards are exported and imported as ipuz ArrowWord files | accepted |
| [0060](0060-missing-pictures-block-publish.md) | A picture without a file blocks Publish in the editor | accepted; superseded in part by 0077 |
| [0077](0077-publishing-checks-picture-files.md) | Publishing checks picture files, and removed names are not reused | accepted; supersedes in part 0060; adds to 0053 |

## Authoring and clue picker

| ADR | Decision | Status |
| --- | --- | --- |
| [0003](0003-immutable-clue-answers.md) | Clue answers are immutable; clues are archived, not deleted | accepted; superseded in part by 0011; added to by 0070; added to by 0078 |
| [0007](0007-author-area-frame-and-editor.md) | Author area in the site frame; 32px editor cells and keyboard grid | accepted; superseded in part by 0011, 0073 |
| [0020](0020-clue-picker-combobox.md) | The clue picker is an always-visible combobox list | accepted; superseded in part by 0022, 0023; added to by 0021 |
| [0021](0021-picker-fits-the-grid.md) | The clue picker follows the grid: crossings filter it and use ranks it | accepted; adds to 0020 |
| [0022](0022-picker-slots-undo-sheet.md) | Empty slots show candidate counts, a pick can be undone, phones get a bottom sheet | accepted; superseded in part by 0069; supersedes in part 0020 |
| [0023](0023-save-on-leaving-the-picker.md) | A typed clue is saved when focus leaves the fields and the picker | accepted; superseded in part by 0070; supersedes in part 0020 |
| [0034](0034-clear-drafts-on-sign-out.md) | Clear local draft copies on sign-out | accepted |
| [0055](0055-picture-descriptions-warn.md) | A picture without a description is a warning, not an error | accepted |
| [0069](0069-editor-undo.md) | The editor has one undo, for picks, deletes, taps that add a clue, and moves | accepted; supersedes in part 0022 |
| [0070](0070-save-clues-that-fit.md) | The bank takes a typed clue once it fits; a correction archives the attempt | accepted; supersedes in part 0023; adds to 0003 |
| [0071](0071-refused-publish-names-clues.md) | A refused publish names the clues, not the server's text | accepted; supersedes in part 0039 |
| [0072](0072-editor-clue-fields-within-reach.md) | The editor keeps the clue fields within reach on small screens | accepted |
| [0073](0073-editor-zoom-levels.md) | The editor has the solver's zoom levels; `fit` goes below 32px | accepted; supersedes in part 0007 |

## Pictures

| ADR | Decision | Status |
| --- | --- | --- |
| [0028](0028-picture-definitions.md) | A clue's definition is text or a picture | accepted; added to by 0053 |
| [0035](0035-picture-source-not-owner-bound.md) | A picture's file is not bound to its owner's folder | accepted |
| [0045](0045-picture-limit-on-insert.md) | The picture limit is held by a trigger | accepted |
| [0046](0046-pictures-are-checked-at-review.md) | Pictures are checked at review, not at upload | accepted; superseded in part by 0053 |
| [0053](0053-moderators-manage-pictures.md) | Moderators manage pictures on /admin | accepted; added to by 0077, 0078; supersedes in part 0046; adds to 0010, 0028 |
| [0078](0078-removed-clues-keep-their-answer.md) | A removed clue keeps its answer for its author | accepted; adds to 0053, 0003 |

## Solver and sessions

| ADR | Decision | Status |
| --- | --- | --- |
| [0014](0014-sessions-read-by-id.md) | A session is read by its id; sync is broadcast by the database | accepted; superseded in part by 0040, 0041; adds to 0015 |
| [0015](0015-shared-sessions-link-is-the-secret.md) | Shared sessions: the link is the secret; no accounts, no reset | accepted; superseded in part by 0041, 0048, 0058; added to by 0014, 0019 |
| [0017](0017-solver-zoom-levels.md) | Solver zoom is three discrete levels, laid out by CSS | accepted |
| [0019](0019-solver-writes-queued-in-the-tab.md) | Solver writes are queued and retried in the tab; the screen shows saved state plus pending writes | accepted; superseded in part by 0062; adds to 0015 |
| [0040](0040-broadcast-is-a-signal.md) | A session broadcast is a signal to read the session again | accepted; added to by 0050; supersedes in part 0014 |
| [0041](0041-rate-limits-and-session-expiry.md) | Sessions are rate limited in the database and expire after 90 idle days | accepted; supersedes in part 0014, 0015 |
| [0047](0047-player-names-expire-in-the-browser.md) | Player names expire in the browser | accepted |
| [0048](0048-session-id-in-url-fragment.md) | The session id is in the URL fragment, so the host never receives it | accepted; superseded in part by 0049, 0065; added to by 0057; supersedes in part 0015 |
| [0050](0050-realtime-channels-stay-public.md) | Realtime channels stay public; usage is watched | accepted; added to by 0058; adds to 0040 |
| [0056](0056-solver-grid-semantics.md) | The solver grid is an ARIA grid; the live line stays the typing announcement | accepted |
| [0057](0057-last-game-kept-in-the-browser.md) | The last unfinished game is kept in the browser | accepted; adds to 0048 |
| [0058](0058-player-cursors-broadcast.md) | Players' cursors are broadcast on the presence channel | accepted; superseded in part by 0076; supersedes in part 0015; adds to 0050 |
| [0076](0076-ten-player-colours.md) | Ten player colours | accepted; supersedes in part 0058 |
| [0061](0061-reveals-kept-in-the-browser.md) | What was revealed in a game is kept in the browser | accepted; superseded by 0064 |
| [0062](0062-unsaved-letters-kept-in-the-browser.md) | Letters not yet saved are kept in the browser and restored after a reload | accepted; supersedes in part 0019 |
| [0063](0063-play-again-derives-the-next-session.md) | "Play again" derives the next session's id | accepted |
| [0064](0064-reveals-shared-in-the-session.md) | Reveals are shared in the session, and lock the letter for everyone | accepted; supersedes 0061 |
| [0065](0065-cut-off-game-links.md) | A cut-off game link still leads to its board | accepted; superseded in part by 0067; supersedes in part 0048 |
| [0067](0067-game-not-found-starts-a-game.md) | "Game not found" starts a new game itself | accepted; supersedes in part 0065 |
| [0066](0066-phone-header-one-sticky-row.md) | Below 1024px only one header row stays on screen | accepted; superseded in part by 0074; supersedes in part 0009 |
| [0068](0068-clue-bar-states-word-lengths.md) | The clue bar states the word lengths of a multi-word answer | accepted; adds to 0008 |

## Accounts and moderation

| ADR | Decision | Status |
| --- | --- | --- |
| [0009](0009-auth-on-public-pages.md) | Optional sign-in on the public pages; one auth provider, none on the game page | accepted; superseded in part by 0054, 0066; adds to 0018 |
| [0010](0010-admin-moderation-page.md) | Admin page for catalog moderation | accepted; superseded in part by 0043; added to by 0053; adds to 0016 |
| [0012](0012-published-board-text-editable.md) | A published board's title and description stay editable; a change is reviewed again | accepted; superseded in part by 0037; adds to 0016 |
| [0018](0018-optional-accounts-private-likes.md) | Accounts only add memory; likes are private; sessions carry no user | accepted; superseded in part by 0036; added to by 0009 |
| [0036](0036-sign-up-closed.md) | Sign-up is closed; accounts are opened by hand | accepted; supersedes in part 0016, 0018 |
| [0037](0037-unlist-on-text-change.md) | A listed board leaves the list when its text changes | accepted; supersedes in part 0012 |
| [0043](0043-unlist-and-take-down-need-no-version.md) | Unlist and take down do not depend on the version the moderator saw | accepted; supersedes in part 0010 |
| [0054](0054-account-control-on-all-site-pages.md) | The account control is on every site page except the game | accepted; supersedes in part 0009 |

## Site and tests

| ADR | Decision | Status |
| --- | --- | --- |
| [0006](0006-homepage-route-and-fonts.md) | Marketing page at `/`, list at `/play`; self-hosted fonts | accepted; superseded in part by 0013, 0074 |
| [0011](0011-one-personal-area.md) | One personal area at `/me`; the editor stays under `/author` | accepted; supersedes in part 0003, 0007 |
| [0013](0013-fonts-woff2-hebrew-latin.md) | Self-hosted fonts ship as `woff2`, Hebrew and Latin only | accepted; supersedes in part 0006 |
| [0024](0024-component-tests-for-screen-states.md) | Screen states are tested as components, starting with `/admin` | accepted |
| [0074](0074-home-page-leads-with-a-board.md) | The home page leads with a board you can type in, and starts a game in one tap | accepted; supersedes in part 0006, 0066 |
| [0079](0079-jsdoc-type-checking.md) | App code is type-checked from JSDoc, with no TypeScript sources | accepted |

## CI, hosting and operations

| ADR | Decision | Status |
| --- | --- | --- |
| [0027](0027-least-privilege-ci.md) | CI runs pinned code with the least access it needs | accepted |
| [0029](0029-secret-scan-in-ci.md) | Secrets are scanned in CI, not on commit | accepted; superseded in part by 0030, 0049 |
| [0030](0030-ci-on-pull-requests-only.md) | CI runs on pull requests only, and docs-only changes skip E2E | accepted; superseded in part by 0049; added to by 0042; supersedes in part 0029 |
| [0032](0032-main-takes-only-checked-pull-requests.md) | `main` takes only pull requests with passing checks | accepted; superseded in part by 0049 |
| [0038](0038-content-security-policy.md) | A strict Content-Security-Policy, HSTS at the proxy | accepted; superseded in part by 0049 |
| [0042](0042-sql-only-changes-skip-e2e.md) | SQL-only changes skip E2E | accepted; superseded in part by 0049; adds to 0030 |
| [0049](0049-cloudflare-workers-hosting.md) | Production is Cloudflare Workers, deployed after CI and approval | accepted; superseded in part by 0075; supersedes in part 0029, 0030, 0032, 0038, 0042, 0048 |
| [0051](0051-public-reads-egress-watched.md) | Public reads have no request limit; egress is watched | accepted |
| [0075](0075-assets-are-revalidated.md) | A browser asks again before it reuses a built file | accepted; supersedes in part 0049 |

Retired (fully superseded, text in git history): 0025, 0026 → 0028; 0031, 0033 → 0049. Numbers are not reused.
