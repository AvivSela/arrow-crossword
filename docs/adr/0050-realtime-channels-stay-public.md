# 0050: Realtime channels stay public; usage is watched

> **Status:** accepted. Added to by [0058](0058-player-cursors-broadcast.md) (a cursor message). Adds to [0040](0040-broadcast-is-a-signal.md) (the channels stay public). Written 2026-12-18.

## Context

Live play uses two Realtime channels per game: `session-<id>` (a `state` signal from the database, and `flash` from another browser) and `presence:<id>` (the player list). Both are public. Joining a channel needs no sign-in and no check on its name, and the Realtime message and connection limits belong to the whole project.

Players have no account and the game link is the only secret ([0014](0014-sessions-read-by-id.md)). A Realtime policy could therefore only test that a channel name matches a real session. That would not stop a client from using the shared limits through a session of its own.

Private channels need a policy on `realtime.messages` run by hand, a database trigger that sends privately, a client that opens private channels, and public access turned off in the project settings. These steps must land together, or live play stops for everyone.

## Decision

- Channels stay public, as in [0040](0040-broadcast-is-a-signal.md).
- Nothing a channel carries is trusted. `state` only makes the client read `get_session`; `flash` keys and player ids and names are checked on arrival; every write goes through a database function with its own limits ([0041](0041-rate-limits-and-session-expiry.md)).
- Realtime usage is watched in the Supabase dashboard, and the usage reports are checked after launch and after any change to live play.

## Consequences

- Anyone with the project's public key can join a game channel, or a made-up one, and send messages there. Harm is limited to noise in the `flash` and presence signals and to using up shared limits, which could slow live sync. Saving letters does not depend on Realtime, which retries.
- Revisit when players sign in, when usage approaches a plan limit or shows abuse, or when a policy that fits players without accounts is available. Private channels then need one migration, a client change and updated test stubs, shipped in that order.
