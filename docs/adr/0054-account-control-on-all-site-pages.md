# 0054: The account control is on every site page

> **Status:** accepted. Supersedes in part [0009](0009-auth-on-public-pages.md) (no account control on the legal pages, `/contact` and not-found).

**Context.** [0009](0009-auth-on-public-pages.md) left the legal pages, `/contact` and not-found without sign-in UI. A signed-in visitor on those pages lost "My page" and "Sign out", so the header differed from page to page.

**Decision.**
- The legal pages, `/contact` and not-found sit under the same `AuthProvider` layout route in `src/App.jsx` and pass `account` to `SiteShell`.
- Only the game page (`/b/:boardId/s`) has no account control. This supersedes the 0009 bullet about legal, contact and not-found.

**Consequences.**
- The signed-in header is the same on every site page.
- supabase-js auth state is now also loaded on the legal pages and not-found.
- No new component, copy or CSS.
