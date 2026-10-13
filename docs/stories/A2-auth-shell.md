# A2 (agent): Auth provider and guarded `/author` shell

Design: §1. Depends on: none. Live sign-in check needs H1.

## Context to read

`src/App.jsx`, `src/supabaseClient.js`, `src/pages/AuthorPage.jsx` (only to link to it), `src/pages/Message.jsx`.

## Change

1. `src/supabaseClient.js`: add `{ auth: { flowType: 'pkce' } }` to `createClient`. Keep it the only client.
2. `src/auth/AuthProvider.jsx`: context exposing `{ user, loading, signIn, signOut }`; `getSession()` once, then `onAuthStateChange`; `signIn` = `signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin + '/author' } })`. Treat `user.is_anonymous` as signed out.
3. `src/pages/author/RequireAuth.jsx`: shows a minimal Google sign-in screen when signed out, children when signed in, nothing while `loading`.
4. `src/pages/author/AuthorRoutes.jsx` (default export): wraps `AuthProvider` + `RequireAuth`; routes `/author` (placeholder "My boards": "signed in as {email}", sign-out button, link to `/author/local`) and `/author/local` (the existing `AuthorPage`, only when `import.meta.env.DEV`).
5. `src/App.jsx`: replace the DEV-gated `AuthorPage` route with `<Route path="/author/*" element={<Suspense fallback={null}><AuthorRoutes /></Suspense>} />`, where `AuthorRoutes` is `lazy()` and ungated. `AuthProvider` must not wrap any solver route.
6. Update CLAUDE.md: the `/author` bullet in Commands and the architecture mention.

## Acceptance criteria

- `npm run build` succeeds; `grep -rl "BoardEditor\|AuthorPage" dist/assets` shows editor code only in a separate chunk, not in the entry chunk (the entry chunk is the one referenced by `dist/index.html`).
- `npm run dev`: signed out, `/author` shows the sign-in screen; `/`, `/b/board-1` and an existing session URL behave as before.
- (After H1, manual) sign in lands on `/author` showing the email; reload keeps it; sign out returns to the sign-in screen; in the same browser, typing a letter in a session still syncs to a second anonymous browser.

## Out of scope

Any database change, the real editor, board listing.
