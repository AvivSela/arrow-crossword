# 0034: Clear local draft copies on sign-out

> **Status:** accepted.

## Context

The draft editor mirrors every edit to `localStorage` (`author:draft:<id>`) as a safety net for failed saves and closed tabs. Nothing removed these copies, so on a shared computer the next person could read the previous author's drafts after sign-out.

## Decision

- `src/localDrafts.js` owns the key prefix. `clearDrafts()` removes `author:draft:*` and the dev editor's `author:draft`; language and zoom keys stay.
- `AuthProvider` calls it on the `SIGNED_OUT` auth event, so the Sign out button, a session revoked elsewhere and a sign-out in another tab are all covered.
- The header's Sign out button asks first when a copy is `dirty` (it holds edits the row may not have): "Sign out anyway" or Cancel.
- Closing a tab without signing out keeps the copies, so the safety net still works.

## Consequences

- A forced sign-out (revoked or expired session) deletes unsaved edits without a warning. Accepted: leaking drafts is the worse outcome, and the server copy is at most one autosave behind.
- Anything new that keeps author data in `localStorage` under another prefix must be added to `src/localDrafts.js`.
