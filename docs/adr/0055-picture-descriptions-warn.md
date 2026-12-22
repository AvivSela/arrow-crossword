# 0055: A picture without a description is a warning, not an error

> **Status:** accepted. Written 2026-12-22.

## Context

A picture clue has an optional description, which is the only text a screen reader has for it (WCAG 1.1.1). Without one the solver hears only "Picture clue". Authors were not told. Requiring a description at publish would block a board for a field that is optional in the data model, and `publish_board` runs its own server-side checks, which a client-side rule cannot change.

## Decision

- `validateBoard` reports the warning `image-no-description` for each picture clue whose description is empty. It is never an error, so it neither blocks Publish nor fails `scripts/validate-board.mjs`.
- The editor shows the warning in the validation list, worded in plain language, and a prompt under the description field while it is empty.
- The solver already uses the description as the picture's `alt` text and falls back to "Picture clue".

## Consequences

- Authors are pushed, not forced; boards can still be published without descriptions.
- If many published pictures stay undescribed, make it an error here and in the server check (a new ADR then supersedes this one).
