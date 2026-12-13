# 0045: The picture limit is held by a trigger

> **Status:** accepted. Written 2026-12-13.

## Context

The limit of 200 pictures per author was part of the upload policy (`0020`) only. It belongs with the row being written, like the other per-user limits.

## Decision

- An `after insert` trigger on `storage.objects` (migration `0031`) counts the files in the author's folder of `board-images` and refuses one past 200.
- It takes the per-user advisory lock of the other limits.
- It reads the author from the file's folder, not from `auth.uid()`.
- The policy of `0020` stays as it is.

## Consequences

- The limit applies to every new file in an author's folder, the operator's uploads included. Files outside a folder are not counted; authors cannot write them.
- The trigger lives in a schema Supabase manages. Triggers on `storage.objects` are allowed there; `rls-check.sql` shows that it is still in place.
- The number 200 is in two places: `0020` and `0031`.
