# Decision records (ADRs)

Short records of *why* a decision was made, so nobody (human or agent) re-litigates it. One file per decision, numbered, never rewritten: to change a decision, add a new ADR and mark the old one `superseded by NNNN`.

Format: Status, Context, Decision, Consequences. Keep each under a page. File names are `NNNN-title.md`.

| ADR | Decision | Status |
| --- | --- | --- |
| [0001](0001-snapshot-on-publish.md) | Freeze clue/answer into a snapshot on publish | accepted |
| [0002](0002-derive-direction-and-roles.md) | Derive arrows and cell roles; never store them | accepted |
| [0003](0003-immutable-clue-answers.md) | Clue answers are immutable; clues are archived, not deleted | accepted |
| [0004](0004-sql-applied-by-hand.md) | Schema and board SQL is applied by hand in the Supabase editor | accepted |
| [0005](0005-logical-coordinates-rtl.md) | Store logical coordinates; mirror for RTL at render time | accepted |
| [0006](0006-homepage-route-and-fonts.md) | Marketing page at `/`, list at `/play`; self-hosted fonts | accepted; font files superseded by 0013 |
| [0007](0007-author-area-frame-and-editor.md) | Author area in the site frame; 32px editor cells and keyboard grid | accepted |
| [0008](0008-answers-keep-spaces.md) | Answers keep their spaces; only letters fill cells | accepted |
| [0009](0009-auth-on-public-pages.md) | Optional sign-in on the public pages; one auth provider, none on the game page | accepted; legal, contact and not-found superseded by 0054 |
| [0010](0010-admin-moderation-page.md) | Admin page for catalog moderation | accepted; version check superseded by 0043 |
| [0011](0011-one-personal-area.md) | One personal area at `/me`; the editor stays under `/author` | accepted |
| [0012](0012-published-board-text-editable.md) | A published board's title and description stay editable; a change is reviewed again | accepted; `listed` rule superseded by 0037 |
| [0013](0013-fonts-woff2-hebrew-latin.md) | Self-hosted fonts ship as `woff2`, Hebrew and Latin only | accepted |
| [0014](0014-sessions-read-by-id.md) | A session is read by its id; sync is broadcast by the database | accepted; use of the sent state superseded by 0040 |
| [0015](0015-shared-sessions-link-is-the-secret.md) | Shared sessions: the link is the secret; no accounts, no reset | accepted; no expiry superseded by 0041, id moved to the URL fragment by 0048 |
| [0016](0016-thin-server-authoring.md) | Open authoring on a thin server: unlisted by default, publish locks, change by copy | accepted; editor-only puzzle checks superseded by 0037 |
| [0017](0017-solver-zoom-levels.md) | Solver zoom is three discrete levels, laid out by CSS | accepted |
| [0018](0018-optional-accounts-private-likes.md) | Accounts only add memory; likes are private; sessions carry no user | accepted |
| [0019](0019-solver-writes-queued-in-the-tab.md) | Solver writes are queued and retried in the tab; the screen shows saved state plus pending writes | accepted |
| [0020](0020-clue-picker-combobox.md) | The clue picker is an always-visible combobox list | accepted; on phones superseded by 0022, save timing by 0023 |
| [0021](0021-picker-fits-the-grid.md) | The clue picker follows the grid: crossings filter it and use ranks it | accepted |
| [0022](0022-picker-slots-undo-sheet.md) | Empty slots show candidate counts, a pick can be undone, phones get a bottom sheet | accepted |
| [0023](0023-save-on-leaving-the-picker.md) | A typed clue is saved when focus leaves the fields and the picker | accepted |
| [0024](0024-component-tests-for-screen-states.md) | Screen states are tested as components, starting with `/admin` | accepted |
| [0025](0025-picture-clues.md) | Picture clues are board geometry; their files are add-only | superseded by 0028, except its add-only files |
| [0026](0026-one-answer-per-picture.md) | The picture is the clue, with one answer | superseded by 0028 |
| [0027](0027-least-privilege-ci.md) | CI runs pinned code with the least access it needs | accepted |
| [0028](0028-picture-definitions.md) | A clue's definition is text or a picture | accepted |
| [0029](0029-secret-scan-in-ci.md) | Secrets are scanned in CI, not on commit | accepted; no longer on pushes to `main`, see 0030 |
| [0030](0030-ci-on-pull-requests-only.md) | CI runs on pull requests only, and docs-only changes skip E2E | accepted; changed by 0049 |
| [0031](0031-server-pulls-deploys.md) | The server pulls deploys; no self-hosted runner | accepted; superseded by 0049 |
| [0032](0032-main-takes-only-checked-pull-requests.md) | `main` takes only pull requests with passing checks | accepted |
| [0033](0033-pinned-unprivileged-image.md) | The web image is pinned, unprivileged and scanned | accepted; superseded by 0049 |
| [0034](0034-clear-drafts-on-sign-out.md) | Clear local draft copies on sign-out | accepted |
| [0035](0035-picture-source-not-owner-bound.md) | A picture's file is not bound to its owner's folder | accepted |
| [0036](0036-sign-up-closed.md) | Sign-up is closed; accounts are opened by hand | accepted |
| [0037](0037-unlist-on-text-change.md) | A listed board leaves the list when its text changes | accepted |
| [0038](0038-content-security-policy.md) | A strict Content-Security-Policy, HSTS at the proxy | accepted; changed by 0049 |
| [0039](0039-server-validates-board-structure.md) | The server checks board structure when a board is published | accepted; picture line superseded by 0044 |
| [0040](0040-broadcast-is-a-signal.md) | A session broadcast is a signal to read the session again | accepted |
| [0041](0041-rate-limits-and-session-expiry.md) | Sessions are rate limited in the database and expire after 90 idle days | accepted |
| [0042](0042-sql-only-changes-skip-e2e.md) | SQL-only changes skip E2E and the image scan | accepted |
| [0043](0043-unlist-and-take-down-need-no-version.md) | Unlist and take down do not depend on the version the moderator saw | accepted |
| [0044](0044-server-checks-picture-positions.md) | Publishing checks picture positions | accepted |
| [0045](0045-picture-limit-on-insert.md) | The picture limit is held by a trigger | accepted |
| [0046](0046-pictures-are-checked-at-review.md) | Pictures are checked at review, not at upload | accepted |
| [0047](0047-player-names-expire-in-the-browser.md) | Player names expire in the browser | accepted |
| [0048](0048-session-id-in-url-fragment.md) | The session id is in the URL fragment, so the host never receives it | accepted |
| [0049](0049-cloudflare-workers-hosting.md) | Production is Cloudflare Workers, deployed after CI and approval | accepted |
| [0050](0050-realtime-channels-stay-public.md) | Realtime channels stay public; usage is watched | accepted |
| [0051](0051-public-reads-egress-watched.md) | Public reads have no request limit; egress is watched | accepted |
| [0052](0052-answer-path-bends-once-at-start.md) | An answer path turns at most once, right after its first cell | accepted |
| [0053](0053-moderators-manage-pictures.md) | Moderators manage pictures on /admin | accepted |
| [0054](0054-account-control-on-all-site-pages.md) | The account control is on every site page except the game | accepted |
| [0055](0055-picture-descriptions-warn.md) | A picture without a description is a warning, not an error | accepted |
| [0056](0056-solver-grid-semantics.md) | The solver grid is an ARIA grid; the live line stays the typing announcement | accepted |
| [0057](0057-last-game-kept-in-the-browser.md) | The last unfinished game is kept in the browser | accepted |
| [0058](0058-player-cursors-broadcast.md) | Players' cursors are broadcast on the presence channel | accepted |
