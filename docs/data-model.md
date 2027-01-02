# Data model

> **Status:** current. Covers the data model and the validation rules. How the app uses it: [architecture](architecture.md). Unbuilt ideas: [backlog](backlog.md).

## Layers

An author builds arrow-crossword boards and a solver plays a published one. Clue-and-answer pairs are written once and placed on any number of boards, while each board's layout stays its own. Three layers are kept strictly separate:

1. **Clue Bank**: each author's reusable library of `{clue, answer}` pairs, independent of any board.
2. **Board**: grid geometry and cosmetics only (which cells exist, which are blocked). No clue text and no letters.
3. **Placements**: the join layer: this clue sits at this cell and its answer runs along this path.

## Core concepts & terminology

| Term | Meaning |
| --- | --- |
| Cell | One grid square, identified by `{r, c}`. Carries no clue text or letter of its own — only a role and cosmetics. |
| Clue Bank entry | A reusable answer with its definition (a text or a picture), board-agnostic. |
| Placement | One instance of a bank entry appearing on one board: a `clueId` plus the `path` of cells its answer occupies on that board. |
| Path | An ordered list of `{r, c}` coordinates — the cells a placement's answer runs through, in order. |
| Clue cell | The cell where a placement's clue text and direction arrow are displayed. Not itself part of the path. |
| Crossing | A cell that appears in more than one placement's path — the letter it resolves to must agree across all of them. |
| Draft | Board status in which placements resolve their clue text/answer live from the author's Clue Bank. |
| Published | Board status in which placements read from a frozen `snapshot` instead of the live bank. |
| Removed | Board status after a moderator take-down: hidden from everyone but its owner. |
| Snapshot | A copy of `{clue, answer, length, image?}` written into a placement at publish time, decoupling the board from later bank edits. |

## Data model: Clue Bank

Table `clue_bank`, private to its owner ([ADR 0003](adr/0003-immutable-clue-answers.md)).

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | Stable and server-generated. |
| `owner_id` | uuid | Only the owner can read or write the row. |
| `clue` | string | The definition: 1-200 trimmed characters, no control or bidi-override characters. Editable; drafts follow the change. With `image`, an optional description of at most 100, read by screen readers. |
| `image` | string | A picture definition: a file name in the `board-images` bucket ([ADR 0028](adr/0028-picture-definitions.md)). **Immutable.** |
| `answer` | string | 1-30 Hebrew letters, single spaces allowed between words. **Immutable.** |
| `length` | number | Letters only (spaces excluded), derived by the database. |
| `tags` | string\[\] | Column exists; the app does not use it. |
| `archived_at` | timestamp | Archived entries are hidden from the picker but still resolve. The author can restore them in "My clues". There is no delete. |
| `created_at`, `updated_at` | timestamp | |

`(owner_id, clue, answer)` is unique.

A moderator's picture take-down is the one thing that deletes an entry. Table `removed_clues` then keeps its `id`, `owner_id`, `answer` and `created_at`, readable by the owner only ([ADR 0078](adr/0078-removed-clues-keep-their-answer.md)).

## Data model: Board

A board holds pure geometry and cosmetics — no clue text, no letters.

```json
{
  "id": "board-1",
  "title": "חידת דוגמה",
  "description": "תשבץ קצר להתחלה",
  "status": "draft",
  "listed": false,
  "rows": 4,
  "cols": 5,
  "cells": [
    [ {"role": "block"}, {"role": "open"}, {"role": "open"}, {"role": "open"}, {"role": "open"} ]
  ],
  "placements": [ "...see next section..." ],
  "created_at": "2026-09-10T09:00:00Z",
  "updated_at": "2026-09-20T14:30:00Z"
}
```

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | Stable board identifier. Lower case: an address with upper case is redirected. |
| `title` | string | The board's name, 1-80 characters. |
| `description` | string | Optional text for players, one line of at most 300 characters, shown on the board's page. |
| `status` | `"draft"` \| `"published"` \| `"removed"` | Draft placements resolve clue content from the bank; the others read their frozen `snapshot`. |
| `owner_id`, `listed`, `published_at`, `reviewed_at`, `created_at`, `updated_at` | row columns | Set by defaults, `publish_board` and moderation, never by the editor. |
| `rows` / `cols` | number | Grid dimensions. Resizing rebuilds the `cells` array, preserving existing cells that still fit and defaulting new ones to `open`. |
| `cells` | 2D array | Only two roles at this layer: `"block"` (unused, rendered solid) or `"open"` (available for a placement's path or clue position). No `"clue"` role here — whether an open cell is currently a clue-display cell is *derived* from the placements that reference it (see Derived rendering). |
| `placements` | array | See the Placement schema. |

Keeping `cells` this thin is deliberate: a cell's meaning (block, clue display, or part of an answer path) is fully determined by placements, so the board and the placements can never disagree about what a cell *is* — only about geometry, which is validated separately.

## Data model: Placement

A stored draft placement is only `{ clueCellPos, path, clueId }`, or `{ clueCellPos, path }` while its clue is not yet in the bank. A published one has the full shape:

```json
{
  "id": "p1",
  "clueId": "c-0001",
  "clueCellPos": {"r": 0, "c": 4},
  "path": [
    {"r": 0, "c": 3},
    {"r": 0, "c": 2},
    {"r": 0, "c": 1},
    {"r": 1, "c": 1}
  ],
  "snapshot": { "clue": "...", "answer": "תפוח", "length": 4 }
}
```

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | Unique within the board. Assigned on publish (`p1..pN`); drafts store none. |
| `clueId` | string | Reference into the owner's Clue Bank. Resolved while `status: "draft"`; kept on published placements as provenance. |
| `clueCellPos` | `{r, c}` | The single cell where this placement's clue text and arrow are displayed. A cell may host up to 2 placements' clues (rendered as two halves of the cell). Must be adjacent to `path[0]` (the direction from `clueCellPos` to `path[0]` is what the arrow points). |
| `path` | `{r, c}`\[\] | Ordered cells the answer occupies, `path[0]` = first letter. Length must equal the number of letters in the answer. |
| `pictureAt` | `{r, c}` | Picture clues only: the top-left cell of the 2×2 picture; `clueCellPos` is one of its cells, and a pending one also keeps `image`. |
| `snapshot` | object | Absent from a stored draft. Set to `{clue, answer, length, image?}` at publish time; from then on rendering reads this instead of the live bank entry. |

**Why direction isn't stored per cell:** the arrow shown at `clueCellPos`, and the flow direction used for auto-advance while solving, are both *computed* from consecutive coordinates in `path` (and from `clueCellPos` → `path[0]`) rather than stored redundantly on each cell. This removes an entire class of bugs where a hand-set arrow disagrees with where the path actually goes — there is exactly one source of truth for geometry.

**Crossings:** two placements may share a coordinate in their `path` arrays. That shared cell must resolve to the same letter under both placements — enforced at validation time (see Validation rules), not by the data structure itself.

## Draft and published

**Draft:** each placement resolves `clueId` against the owner's bank. The editor holds the result as `snapshot: {clue, answer}`.

**Publish** (`publish_board`): copies `{clue, answer, length, image?}` into each `placement.snapshot`, assigns ids `p1..pN`, sets `status = 'published'` and leaves the board unlisted. Every placement needs a resolvable `clueId`. The structural rules below are also checked here and refuse the publish with `invalid board: <rule>: ...` ([ADR 0039](adr/0039-server-validates-board-structure.md)); the rest are checked by the editor only ([ADR 0016](adr/0016-thin-server-authoring.md)).

**After publishing**, all rendering reads the snapshot, so bank edits never reach solvers ([ADR 0001](adr/0001-snapshot-on-publish.md)). There is no unpublish or re-publish: to change a board, copy it. The two exceptions are the owner refreshing one clue's text (`refresh_snapshot`) and editing the title or description ([ADR 0012](adr/0012-published-board-text-editable.md)).

## Validation rules

Implemented in `src/validateBoard.js` and run by the editor and `scripts/validate-board.mjs`. Errors block publishing in the editor. The server enforces the structural rules (`structure`, `in-bounds`, `blocked-cell`, `adjacency`, `length-match`, `crossing-agreement`, `clue-cell-capacity`, `clue-in-path`) only inside `publish_board` ([ADR 0039](adr/0039-server-validates-board-structure.md)); nothing is enforced on write.

| Rule | Check | Severity |
| --- | --- | --- |
| `structure` | Positive `rows`/`cols`, at most 21 (`MAX_SIZE`); `cells` matches them with roles `block`/`open`; at most 150 placements; unique ids; non-empty paths | Error |
| `in-bounds` | Every path cell and `clueCellPos` is inside the grid | Error |
| `blocked-cell` | No path cell or clue cell is a block | Error |
| `adjacency` | `clueCellPos` touches `path[0]`; consecutive path cells are orthogonally adjacent | Error |
| `snapshot` | `snapshot.answer` is present | Error |
| `clue-text` | Clue is 1-200 trimmed characters with no control or bidi-override characters | Error |
| `answer-charset` | Answer is 1-30 Hebrew letters `א-ת`, single spaces between words; on failure the next two checks are skipped | Error |
| `path-shape` | A path is straight, or turns once right after its first cell (the clue cell's arrow can show no more). Editor and `validate-board.mjs` only; the server doesn't check it, since a late turn mis-draws the arrow without breaking rendering ([ADR 0052](adr/0052-answer-path-bends-once-at-start.md)) | Error |
| `length-match` | Path length equals the number of letters | Error |
| `crossing-agreement` | A shared cell implies the same letter in every placement | Error |
| `clue-cell-capacity` | At most 2 clues in a cell | Error |
| `clue-in-path` | A clue cell is not also an answer cell | Error |
| `description` | A string of at most 300 characters with no control or bidi-override characters | Error |
| `clue-uncommitted` | With `requireClueId`: every placement has a `clueId` | Error |
| `clue-removed` | Editor only: a take-down deleted the clue's bank entry and it has no new picture or text definition; replaces the errors that follow from it | Error |
| `clue-long` | A clue over 40 characters, which may not fit in its grid cell | Warning |
| `image-no-description` | A picture clue with no visible description (screen readers have only this text; [ADR 0055](adr/0055-picture-descriptions-warn.md)) | Warning |
| `image-*` | Picture clues: at most 6, inside the grid, on open cells, apart from each other, from every path and from other clues, with their clue cell under them, a plain file name and a short description | Error |
| `clue-duplicate` | The same `clueId` used twice on a board | Warning |

A clue whose `clueId` is no longer in the bank loads without description or picture. A picture clue gets the answer `removed_clues` kept, and the editor reports `clue-removed`. `validate-board.mjs` has no bank: such a clue fails its picture or text rules. `validate-board.mjs --legacy` drops `answer-charset` errors, for the English `board-1`. Incremental scripts such as `supabase/boards/add_vertical_placement.sql` are skipped, because their result depends on existing rows; check those with `--board <id>` after running them.

**Dual intersection** (every answer cell shared by two words) is a stated goal, not enforced: existing boards have cells on a single path.

## Derived rendering

Nothing about a cell's *displayed* role is stored on the cell itself — it is computed each render from the board's `cells` array plus its `placements`:

```
for each cell (r, c):
  if cells[r][c].role == "block":        → render as a solid block
  else if (r, c) is under a picture:      → part of the picture, with the arrow of its clue if it starts there (no text)
  else if (r, c) matches some placement.clueCellPos:
                                          → render as a clue tile (split into stacked halves if 2 placements match),
                                            for each matching placement:
                                              text  = snapshot.clue (the editor fills it from the bank for a draft)
                                              arrow = direction(clueCellPos → path[0]) of that placement
  else if (r, c) appears in some placement.path:
                                          → render as an answer tile (letter input in play mode)
  else:                                   → render as an open, unused tile (author sees this as "needs a placement")
```

`direction(from, to)` is a pure function of two coordinates — compares row/col deltas and returns one of `right | left | up | down`. The same function derives the auto-advance direction for a solver: from the currently-filled cell to the *next* cell in whichever placement's path it belongs to.

**A crossing cell** (present in two placements' paths) renders once, as a single answer tile; its correctness check (see Player interaction flow) considers both placements' expected letters at that position — which validation has already guaranteed agree.

## Editing and solving

In the editor the author shapes the grid with block and open cells, clicks an open cell to add a clue, then clicks adjacent cells one at a time to draw its answer path. The clue and answer are typed or picked from the bank, and validation runs live.

Solvers type one letter per cell, advancing along the path. A crossing cell is one letter shared by both words, and a board is solved when every answer cell matches.
