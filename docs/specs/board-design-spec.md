# Arrow Crossword — Board Design Spec
> **Status:** target architecture (the code implements part of it). **Authority:** data model, validation rules, editor/player flows. Wins over stories and notes.

2026-09-21

## Overview & goals

This system supports two roles: an **author** who builds arrow-crossword boards, and a **solver** who plays a published board. The design's central goal is reuse: clue-and-answer pairs should be written once and placed on any number of boards, while each board's own layout (grid shape, which clue sits where, how paths cross) stays specific to that board.

Three layers, kept strictly separate:

1. **Clue Bank** — a flat, reusable library of `{clue, answer}` pairs, independent of any board.
2. **Board** — grid geometry and cosmetics only (which cells exist, which are blocked). A board holds no clue text and no letters directly.
3. **Placements** — the join layer. Each placement says: *this bank clue sits at this cell and its answer runs along this path, on this board.*

A board also carries a `status` of `draft` or `published`, which governs whether it reads clue content live from the bank or from a frozen copy (see Draft vs Published lifecycle).

## Core concepts & terminology

| Term | Meaning |
| --- | --- |
| Cell | One grid square, identified by `{r, c}`. Carries no clue text or letter of its own — only a role and cosmetics. |
| Clue Bank entry | A reusable `{id, clue, answer}` triple, board-agnostic. |
| Placement | One instance of a bank entry appearing on one board: a `clueId` plus the `path` of cells its answer occupies on that board. |
| Path | An ordered list of `{r, c}` coordinates — the cells a placement's answer runs through, in order. |
| Clue cell | The cell where a placement's clue text and direction arrow are displayed. Not itself part of the path. |
| Crossing | A cell that appears in more than one placement's path — the letter it resolves to must agree across all of them. |
| Draft | Board status in which placements resolve their clue text/answer live from the current Clue Bank. |
| Published | Board status in which placements read from a frozen `snapshot` instead of the live bank. |
| Snapshot | A copy of `{clue, answer, length}` written into a placement at publish time, decoupling the board from later bank edits. |

## Data model: Clue Bank

The bank is a flat collection, keyed by id, with no awareness of any board.

```json
{
  "id": "c-0001",
  "clue": "פרי אדום שנופל רחוק מהעץ שלו",
  "answer": "תפוח",
  "length": 4,
  "tags": ["idiom", "fruit"],
  "createdAt": "2026-09-01T10:00:00Z",
  "updatedAt": "2026-09-15T08:12:00Z"
}
```

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | Stable, immutable. Generate once (UUID or slug); never reused after deletion. |
| `clue` | string | The clue text shown to solvers. Editable at any time — draft boards referencing it pick up the change immediately. |
| `answer` | string | The correct solution string. May contain single spaces between words, which take no cell; strip nikud/diacritics before storing so comparisons are consistent. |
| `length` | number | Number of letters in `answer` (spaces excluded), but stored for cheap lookups (e.g. "show me all 4-letter answers to fill a gap"). Recompute whenever `answer` changes. |
| `tags` | string\[\] | Optional. Category/difficulty/theme labels for filtering and future reuse analytics. |
| `createdAt` / `updatedAt` | timestamp | For auditing and for detecting drift on published boards (see next section). |

The bank has no `boardId`, no path, no position — those live entirely in the placement (next section). This is what makes one bank entry usable across unlimited boards.

## Data model: Board

A board holds pure geometry and cosmetics — no clue text, no letters.

```json
{
  "id": "board-1",
  "title": "חידת דוגמה",
  "description": "תשבץ קצר להתחלה",
  "status": "draft",
  "rows": 4,
  "cols": 5,
  "cells": [
    [ {"role": "block"}, {"role": "open"}, {"role": "open"}, {"role": "open"}, {"role": "open"} ]
  ],
  "placements": [ "...see next section..." ],
  "createdAt": "2026-09-10T09:00:00Z",
  "updatedAt": "2026-09-20T14:30:00Z"
}
```

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | Stable board identifier. |
| `title` | string | Author-facing name, also used as the default save-slot label. |
| `description` | string | Optional text for players, one line of at most 300 characters, shown on the board's page. |
| `status` | `"draft"` \| `"published"` | Governs whether placements resolve clue content live from the bank or from their frozen `snapshot`. |
| `rows` / `cols` | number | Grid dimensions. Resizing rebuilds the `cells` array, preserving existing cells that still fit and defaulting new ones to `block`. |
| `cells` | 2D array | Only two roles at this layer: `"block"` (unused, rendered solid) or `"open"` (available for a placement's path or clue position). No `"clue"` role here — whether an open cell is currently a clue-display cell is *derived* from the placements that reference it (see Derived rendering). |
| `placements` | array | See the Placement schema. |

Keeping `cells` this thin is deliberate: a cell's meaning (block, clue display, or part of an answer path) is fully determined by placements, so the board and the placements can never disagree about what a cell *is* — only about geometry, which is validated separately.

## Data model: Placement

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
  "snapshot": null
}
```

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | Unique within the board. |
| `clueId` | string | Reference into the Clue Bank. Resolved live while `status: "draft"`. |
| `clueCellPos` | `{r, c}` | The single cell where this placement's clue text and arrow are displayed. A cell may host up to 2 placements' clues (rendered as stacked halves, array order = top to bottom). Must be adjacent to `path[0]` (the direction from `clueCellPos` to `path[0]` is what the arrow points). |
| `path` | `{r, c}`\[\] | Ordered cells the answer occupies, `path[0]` = first letter. Length must equal the referenced clue's `answer.length`. |
| `snapshot` | object \| `null` | `null` while draft. Set to `{clue, answer, length}` at publish time; from then on rendering reads this instead of the live bank entry. |

**Why direction isn't stored per cell:** the arrow shown at `clueCellPos`, and the flow direction used for auto-advance while solving, are both *computed* from consecutive coordinates in `path` (and from `clueCellPos` → `path[0]`) rather than stored redundantly on each cell. This removes an entire class of bugs where a hand-set arrow disagrees with where the path actually goes — there is exactly one source of truth for geometry.

**Crossings:** two placements may share a coordinate in their `path` arrays. That shared cell must resolve to the same letter under both placements — enforced at validation time (see Validation rules), not by the data structure itself.

## Draft vs Published lifecycle

**While `status: "draft"`:** every placement resolves `clueId` against the live Clue Bank on each render, in both the editor and any preview-play. Fixing a typo, rewording a clue, or correcting an answer in the bank propagates instantly to every draft board that uses it.

**On Publish:**

1. Validate the board (see Validation rules) — refuse to publish if validation fails.
2. For each placement, look up its current bank entry and write `snapshot = {clue, answer, length}` (copied from the bank entry at that moment).
3. Set `board.status = "published"`.

**From that point on:** all rendering — editor and player alike — reads exclusively from each placement's `snapshot`, never from the live bank. A later edit to the bank entry (even deleting it outright) cannot change what a solver sees on an already-published board.

**Unpublish / revert to draft:** an explicit action that clears every placement's `snapshot` back to `null` and sets `status = "draft"`. This lets an author fix a published board's content without creating a permanent fork — the board simply re-links to the live bank until published again.

**Re-publishing:** simply re-running the Publish steps above, overwriting the existing snapshots with the bank's current content. Useful for intentionally pushing a correction to a live board.

## Validation rules

Run continuously while authoring (to surface problems early) and as a hard gate before publish.

| Rule | Check | Severity |
| --- | --- | --- |
| Length match | `placement.path.length === clue.answer.length` (live bank clue while draft; snapshot once published) | Blocks publish |
| In-bounds path | Every `{r, c}` in `path`, and `clueCellPos`, falls within `[0, rows) x [0, cols)` | Blocks publish |
| No blocked cells in path | Every cell in `path` has `role: "open"`, never `"block"` | Blocks publish |
| Adjacency | `clueCellPos` is orthogonally adjacent to `path[0]`; each consecutive pair in `path` is orthogonally adjacent | Blocks publish |
| Crossing agreement | For any cell shared by two or more placements' paths, the letter each placement implies at that position (from its answer string and index) must match | Blocks publish |
| Orphaned reference | `clueId` does not exist in the Clue Bank (only relevant while draft — published boards are immune via snapshot) | Warns in editor |
| Clue cell capacity | At most 2 placements share the same `clueCellPos` | Blocks publish |
| Duplicate clue in one board | The same `clueId` used by more than one placement on the same board | Warns in editor (allowed, but flagged — some puzzles intentionally reuse an answer) |

Publish should be an all-or-nothing action: if any "Blocks publish" rule fails, list every failure to the author and do not flip `status`.

## Derived rendering logic

Nothing about a cell's *displayed* role is stored on the cell itself — it is computed each render from the board's `cells` array plus its `placements`:

```
for each cell (r, c):
  if cells[r][c].role == "block":        → render as a solid block
  else if (r, c) matches some placement.clueCellPos:
                                          → render as a clue tile (split into stacked halves if 2 placements match),
                                            for each matching placement:
                                              text  = live bank clue (draft) or snapshot.clue (published)
                                              arrow = direction(clueCellPos → path[0]) of that placement
  else if (r, c) appears in some placement.path:
                                          → render as an answer tile (letter input in play mode)
  else:                                   → render as an open, unused tile (author sees this as "needs a placement")
```

`direction(from, to)` is a pure function of two coordinates — compares row/col deltas and returns one of `right | left | up | down`. The same function derives the auto-advance direction for a solver: from the currently-filled cell to the *next* cell in whichever placement's path it belongs to.

**A crossing cell** (present in two placements' paths) renders once, as a single answer tile; its correctness check (see Player interaction flow) considers both placements' expected letters at that position — which validation has already guaranteed agree.

## Editor interaction flow

1. **Set grid geometry.** Author defines `rows`/`cols`, then marks cells `block` or `open` to carve the board's shape.
2. **Pick a clue.** Author searches/browses the Clue Bank (filterable by answer length, tag) or creates a new bank entry inline.
3. **Place it.** Author clicks a starting `open` cell to be `path[0]`, then either:
   - clicks each subsequent cell in order to build the `path` manually, or
   - clicks a direction once and the editor auto-extends the path in a straight line for `answer.length − 1` more cells (fast path for the common straight-line case; manual override still available for paths that must bend).
4. **Place the clue tile.** Author designates the cell adjacent to `path[0]` as `clueCellPos` (often this is proposed automatically as "the open cell just before path\[0\]", with the author free to override).
5. **Live validation feedback.** As soon as a path is drawn, the editor checks length-match, adjacency, and (if it crosses an existing placement) crossing-agreement, surfacing conflicts immediately rather than at publish time.
6. **Iterate.** Repeat 2–4 to fill the grid. Placements can be selected, edited (re-pick clue, redraw path) or deleted at any time while draft.
7. **Publish.** Author runs the full validation gate; on success, snapshots are written and the board flips to `published`.

## Player interaction flow

Only published boards are playable (a draft can be previewed by the author, but treat that as an editor feature, not the solver-facing product).

1. **Render.** Apply Derived rendering logic above; clue tiles show `snapshot.clue` and their computed arrow; path cells become empty input tiles.
2. **Input.** Solver types into a path cell. Two viable UX modes — pick one as the primary and consider offering both:
   - *Per-letter:* one character per tile, auto-advancing along the placement's path (and jumping to the next placement's first cell at the end of one word). Familiar, granular, works well for crossing-heavy grids.
   - *Per-word:* clicking a clue tile focuses its whole path as one editable word; matches this puzzle format's spirit (the author writes an answer as a single unit) and makes typing an answer feel like one action rather than N. Recommendation: build per-letter first (it subsumes per-word as an input mode — per-word can simply fan a typed string out across the path's cells) since it also naturally handles crossings, where a cell is shared between two words.
3. **Check.** For each path cell, compare the solver's typed letter to the expected letter, derived by indexing into `snapshot.answer` at that cell's position within the path. A crossing cell must satisfy both placements simultaneously — guaranteed consistent by validation at publish time.
4. **Feedback.** Color cells correct/incorrect; report per-placement completion ("3 of 7 answers filled correctly") and overall board completion.
5. **Persistence of solver progress** is a separate concern from the board's own data (see Persistence & reuse) — typically per-solver, per-board local state, not written back into the board document itself.

## Persistence & reuse across boards

The Clue Bank is a single collection, stored independently of any board. Any number of boards may hold a placement referencing the same `clueId` — the bank entry is unaware of how many times, or where, it is used.

Suggested storage shape (backend-agnostic, works identically behind a simple key-value store or a relational database):

```
collection: clueBank      — keyed by clueId
collection: boards        — keyed by boardId, embeds its own placements array
```

Placements are stored embedded in their board (they have no independent existence outside a board), while `clueId` is the only pointer crossing the boundary into the shared bank collection. This keeps writes simple: editing a board never touches the bank, and editing the bank never has to know which boards reference it (until publish-time snapshotting, which is a read-then-copy, not a write to the bank).

For a future multi-user/backend version: reuse becomes discoverable ("which boards use this clue") via a reverse index built by scanning boards' placements for a given `clueId` — or, if that query becomes frequent, a denormalized `usageCount` / `usedInBoardIds` field on the bank entry, updated whenever a placement referencing it is added or removed.

## Open questions & future extensions

- **Clue metadata for discovery.** `tags` on the bank entry is a start; a richer model (difficulty rating, category taxonomy, language/dialect variant) would help an author search a growing bank.
- **Multiple phrasings per answer.** Currently one bank entry = one clue = one answer. A future version could let several `clue` variants share one `answer`, so the same solution word can be reused with fresh wording across boards without duplicating the answer itself.
- **Auto-fill / generator assistance.** Given a partially-built grid and a target path length at a gap, suggest bank entries whose `answer.length` fits — a straightforward query once the bank is large enough to be useful for this.
- **Multi-language support.** The clue/answer strings are plain text; if boards in more than one language are wanted, either separate bank collections per language or a `locale` field on each bank entry.
