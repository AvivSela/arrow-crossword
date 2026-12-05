# Backlog

> **Status:** living list of open checks and future work; not in build order.

## Waiting on you

Code for these is merged; the checks were not recorded as done when this list was made (2026-12-05).

**Legal** (details in [launch](guides/launch.md#legal-review))

- Review the Hebrew and English legal texts, including the account and personal-area changes.
- Decide whether take-downs need a removal reason.

**Live checks**

- Admin: list a board and see it on `/play`; take it down and see its page not-found.
- Personal area: redirect URLs cover production and `localhost` with `/**`; a real Google round trip from `/me/boards` and `/me/clues` returns to the same page; create, publish and copy a board; an old `/author` bookmark lands on "My boards"; review the changed Hebrew texts.
- Accounts (recommended): rehearse [account deletion](guides/account-deletion.md) with a throwaway account.
- Decide the "Allow new users to sign up" setting before inviting authors.
- Confirm every expected comment in `supabase/tests/rls-check.sql` for the publish block.
- Claim the legacy boards, if not done: `update boards set owner_id = '<your-auth-uid>' where id in ('board-1','board-2','board-3');` then check they show in "My boards" and can be copied, and that a removed board no longer loads signed out.

**Real devices**

- Solver on iOS Safari and Android Chrome with the keyboard open, portrait and landscape: the cursor cell and clue bar stay visible.
- Pinch to zoom on both: browser page zoom doesn't interfere; no lasting blur (Safari, Firefox).
- The 44px and 64px zoom levels and the scroll margin feel right.

## Solver

- **Clue context menu** (right-click, long-press) on one placement: reveal letter or word, check word, clear word (skip or warn on crossing cells)
- Check button for the whole board
- Clear this word
- Cursors and per-letter attribution (needs `filled_cells` values to carry the `clientId`)
- Pencil mode: "ink all pencil letters"; a private per-player pencil layer
- Word-at-a-time input; progress per clue ("3 of 7")
- A "reconnecting" indicator, and queued or retried writes after a failure

## Solver layout

- Clue list or side panel on large screens
- Landscape phone layout
- "Zoom to the active word" level
- Other players' cursors on the overview map
- Double-tap to zoom needs a different gesture: re-tapping a cell flips the word direction

## Sessions and sharing

- **Shared clue focus:** show which clue a partner is on. Use the existing `presence:${sessionId}` channel with `{ clientId, name, focus: { cell, placement } }`; no schema change. Tint the partner's path in their colour without hiding letters, follow the active placement at crossings and two-clue cells, hide once solved.
- "N people here", or a collapsed roster on narrow phones
- Suggest the last custom name; reserve names while offline; tell same-browser tabs apart
- `/my-sessions` via `localStorage`; "solved" and "in progress" lists for accounts
- Short share URLs (`/s/:sessionId`)
- Session expiry, about 90 days idle, soft first
- Rate limit session creation; decide whether to delete old idle sessions, whose ids could be listed before migration `0018`

## Accounts

- Show a message when Google sign-in returns with `?error=` (sign-up off, or sign-in cancelled)

## Authoring and data model

- Dev editor: load an existing board; move or reorder clues without redrawing the path
- Draw a straight path in one click
- Validation enforced on write, server-side
- Candidate validator rules: open cells on no path, a path visiting a cell twice, duplicate answers on one board, the answer appearing in its clue
- Dual intersection: a warning, an opt-in flag or an error ([data model](data-model.md#validation-rules))
- Clue metadata (tags, difficulty, category, dialect); several phrasings per answer
- Suggest bank entries that fit a gap by length
- Multi-language support
- Which boards use a clue

## Moderation

- Author-visible removal reason, restore button, history tab
- Grid preview, paging, catalog ordering and featuring
- If needed: database-enforced two-factor sign-in, blocking users, blocking session writes on removed boards, notifications, stats, managing moderators in the page

## Public pages

- English version at `/en` with `hreflang`
- Prerendering, if more pages need search or previews
- Hero video, press kit, real testimonials once there are any
