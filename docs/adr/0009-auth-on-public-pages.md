# 0009: Optional sign-in on the public pages

> **Status:** accepted (implemented). Superseded in part by [0054](0054-account-control-on-all-site-pages.md) (no account control on the legal pages, `/contact` and not-found). Superseded in part by [0066](0066-phone-header-one-sticky-row.md) (which row the account control is on, and up to what width). Adds to [0018](0018-optional-accounts-private-likes.md) (where sign-in appears).

**Context.** The accounts epic ([0018](0018-optional-accounts-private-likes.md)) let a visitor sign in to keep a personal page. Until now `AuthProvider` wrapped only the author routes and sign-in always returned to `/author` (the authoring design, now [0016](0016-thin-server-authoring.md)). Anonymous play must stay fully supported.

**Decision.**
- One `AuthProvider`, a pathless layout route in `src/App.jsx` over `/`, `/play`, `/b/:boardId`, `/author/*` and `/me` (the `/me` route arrives with U2). This supersedes "wraps only the author routes" and the fixed `/author` redirect.
- The header account control is opt-in per page (`SiteShell account`).
- `signIn` returns to the current path, without query or hash.
- The game page, the legal pages, `/contact` and not-found have no sign-in UI. Names in sessions stay random.
- Below 640px the control has its own header row. On `/`, which also has the section links, it keeps that row up to 879px and is inline from 880px.
- The control stays between the language button and "Play now" in the DOM on every width (decided 2026-12-03).
- Pages with the control give what is under the header a scroll margin of the header's height, so jumps and keyboard focus are not hidden by it. After a sign-out pressed in the header, focus moves to the sign-in button.

**Consequences.** The header is taller where the control has its own row. There, as an accepted trade-off, Tab goes from the language button down to the account control and then back up to "Play now". `--lp-header-h` in `landing.css` states the header's height per breakpoint by hand and must follow it; the scroll margins and the editor's first-screen height derive from it. supabase-js now manages auth state on the public pages too. A page that passes `account` must be inside the provider, or `useAuth` throws. Signing out from the header also works on the draft editor: edits not yet saved stay in `localStorage` and are offered for restore.
