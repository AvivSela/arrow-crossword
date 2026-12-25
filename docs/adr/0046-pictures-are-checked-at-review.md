# 0046: Pictures are checked at review, not at upload

> **Status:** accepted. Superseded in part by [0053](0053-moderators-manage-pictures.md) (the operator removes bad files by hand). Written 2026-12-14.

## Context

The `board-images` bucket trusts the type an upload declares, so a file can be animated or something else. Rejecting it at upload needs a server function that reads the bytes, which the project does not have.

## Decision

- `/admin` reads each picture's header and warns when it is animated, is not a WebP or JPEG, or cannot be read. `scripts/check-pictures.mjs` runs the same check on every file.
- The operator removes a bad file by hand ([pictures](../guides/pictures.md)).
- The app uploads with a one-hour cache time, not a year.

## Consequences

- A bad file is public until someone notices it. Boards that are not yet reviewed can show one.
- Removal is seen within the hour for files the app uploaded; cached copies are fetched again more often.
- A file sent outside the app chooses its own cache time.
