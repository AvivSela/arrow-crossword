# 0041: Sessions are rate limited in the database and expire after 90 idle days

> **Status:** accepted. Supersedes in part [0014](0014-sessions-read-by-id.md) (session creation is not rate limited). Supersedes in part [0015](0015-shared-sessions-link-is-the-secret.md) (sessions do not expire). Written 2026-12-13.

## Context

Creating and writing sessions needs no account, and the database and Realtime run on a free tier with fixed quotas. The browser calls Supabase directly, so our web server never sees these requests. A CAPTCHA would add a third-party script and cover only the sign-in service; an edge function would add a deploy step and still need counters in the database.

## Decision

- Triggers on `solver_sessions` count new sessions (per client and in total) and writes (per session and per client) in fixed windows, and refuse with HTTP 429 (`0027`, which holds the numbers). The RPCs are unchanged.
- A client is the address the API proxy reports (`cf-connecting-ip`, /64 for IPv6), stored only as a salted hash and deleted within two days.
- The app treats 429 as a temporary failure: letters are kept and retried, and the player is told.
- A daily `pg_cron` job deletes sessions, solved ones too, with no write for 90 days.

## Consequences

- While a limit is reached, new games or saving wait until its window ends.
- Clients behind one shared address share its limits.
- A link to an expired session shows "not found"; viewing a session without typing does not keep it.
