# 0052: An answer path turns at most once, right after its first cell

> **Status:** accepted. Written 2026-12-20.

## Context

A clue cell draws one arrow, straight or bent ([0002](0002-derive-direction-and-roles.md)): the bend is derived from `path[0]` to `path[1]`, so a turn later in the path is never drawn. The editor let authors build such paths anyway (issue #149).

## Decision

- A path is straight, or turns once, right after its first cell. The editor offers only those next cells (`src/pathRules.js`) and ignores other clicks with a message.
- `validateBoard` reports `path-shape` as an error, so an old path is kept as it is, flagged, and cannot be published until it is redrawn.
- The rule is **not** added to `publish_board` or `board_structure_errors` ([0039](0039-server-validates-board-structure.md)): a late turn mis-draws one arrow but never breaks rendering, which is what that list guards.
- Staircase paths are no longer possible.

## Consequences

- A caller of the API can still publish a path with a late turn. Its clue cell then shows a wrong arrow, nothing worse.
- If the rule ever has to hold on the server, add it to both implementations and the shared cases in `src/__fixtures__/boardCases.js`.
- The planned import format (`arrow` plus an optional `turn`) relies on this rule.
