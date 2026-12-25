# 0014: A session is read by its id; sync is broadcast by the database

> **Status:** accepted (implemented; `0017` and `0018` are run by hand). Superseded in part by [0040](0040-broadcast-is-a-signal.md) (the client applies the sent state). Superseded in part by [0041](0041-rate-limits-and-session-expiry.md) (session creation is not rate limited). Adds to [0015](0015-shared-sessions-link-is-the-secret.md) (how session rows are accessed).

**Context.** The link is the secret ([0015](0015-shared-sessions-link-is-the-secret.md)), but `solver_sessions` had an open `select` policy because realtime `postgres_changes` needs it. Anyone with the public anon key could list every session and then write to it or lock it as completed.

**Decision.** No API role selects, updates or deletes the table. A session is read with `get_session(id)` and written through the solver RPCs. A trigger sends each changed state with `realtime.send` to the public channel `session-<id>`, so knowing the id is what grants access for reading, writing and listening. A `revision` column orders states, and the client reads again on every join. Inserts may name only `id`, `board_id` and an empty `filled_cells`, on a published board, and each cell map is capped at 20 KB.

**Consequences.** Broadcasts are not replayed; the read on join covers a gap. Anyone holding a link can also send a forged state to that channel, which adds little to what they can already write. The Realtime setting that allows public channels must stay on. Ids that existed before `0018` may have been copied and stay valid. Session creation is not rate limited.
