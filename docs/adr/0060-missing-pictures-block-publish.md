# 0060: A picture without a file blocks Publish in the editor

> **Status:** accepted. Superseded in part by [0077](0077-publishing-checks-picture-files.md) (publishing checks picture files in the database). Written 2026-12-25.

## Context

A picture clue can point to a file that is not there, for example after an ipuz import ([0059](0059-ipuz-export-import.md)). The editor drew a blank square and offered Publish, and solvers cannot solve a clue they cannot see.

## Decision

- The editor asks Storage for each picture's headers. "Not found" (400 or 404) is the error `image-missing`, which blocks Publish. Not a warning, unlike a missing description ([0055](0055-picture-descriptions-warn.md)).
- Any other answer, or none, counts as present: a bad connection does not block Publish.
- The check is in the browser only. Not in `publish_board`, which would need a migration that reads Storage's tables.

## Consequences

- A call to `publish_board` outside the editor is not checked.
- A file deleted after the editor asked about it is noticed only when the board is opened again.
- The import preview and "My clues" do not report missing pictures.
