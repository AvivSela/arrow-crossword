# 0040: A session broadcast is a signal to read the session again

> **Status:** accepted (implemented). Added to by [0050](0050-realtime-channels-stay-public.md) (the channels stay public). Supersedes in part [0014](0014-sessions-read-by-id.md) (the client applies the sent state). Written 2026-12-13.

## Context

[0014](0014-sessions-read-by-id.md) has the database send each changed state on the session's public channel, and the client applied what arrived. The row in the database is the only state the client needs to trust, and `get_session` already reads it on every join.

## Decision

- A `state` broadcast only says that the session may have changed. The client ignores its content and reads `get_session` (`writerRefresh.js`): one read at a time, started at least 250 ms apart, retried if it fails.
- The `flash` broadcast comes from another browser. Its keys are checked for shape, and the green flash never shows on a wrong letter.
- The channel stays public and the database trigger is unchanged. Private channels were not taken: they need a Realtime policy run by hand, and `flash` would need a second channel.

## Consequences

- Each change costs every open tab one request, and a friend's letter shows one round trip later.
- A lost message is made up by the next one or by the next join, as before.
- The state the trigger sends is now unused. Tabs loaded before the deploy still use it until they reload.
