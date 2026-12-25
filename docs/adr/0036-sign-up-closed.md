# 0036: Sign-up is closed; accounts are opened by hand

> **Status:** accepted. Supersedes in part [0016](0016-thin-server-authoring.md) (anyone with a Google account may build boards). Supersedes in part [0018](0018-optional-accounts-private-likes.md) (any Google user can sign in). Written 2026-12-11 for the access review.

## Context

Google does not restrict who may sign in with the basic scopes. With "Allow new users to sign up" on, anyone with a Google account could become an author.

## Decision

"Allow new users to sign up" stays off in Supabase. To open an account, the operator turns it on, the person signs in once, and the operator turns it off again ([guide](../guides/database-changes.md#operator-queries)).

## Consequences

- New authors and new players cannot create accounts, so likes and the personal page are for existing accounts only. Solving, sharing and joining need no account ([0018](0018-optional-accounts-private-likes.md)).
- The sign-in button stays visible. A stranger who uses it sees "Sign-in was not completed".
- While sign-up is on, anyone can get in; check the account list afterwards.
- Opening sign-up for everyone needs a new decision.
