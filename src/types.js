// @ts-check
// Shared JSDoc typedefs (no runtime code). Shapes are taken from the real code:
// boardDrafts.js (fromRow/toRow), boardRender.js (analyzeBoard/getCellInfo),
// validateBoard.js, and publish_board (supabase/migrations/0008).

/**
 * One grid cell. Only `role` is stored; clue/answer roles are derived at render
 * time (boardRender.js getCellInfo reads `board.cells[r][c].role`).
 * @typedef {{ role: 'open' | 'block' }} Cell
 */

/**
 * A grid coordinate. Logical (not mirrored for RTL).
 * @typedef {{ r: number, c: number }} Pos
 */

/**
 * Frozen clue. Drafts carry `{ clue, answer }` (fromRow, boardDrafts.js);
 * publish_board adds `length` (= path length). With `image` (a name in the `board-images` bucket,
 * never a URL) the definition is that picture, and `clue` its optional description.
 * @typedef {{ clue: string, answer: string, image?: string, length?: number }} Snapshot
 */

/**
 * A placement as the editor and solver see it. `id` ("p1".."pN") exists only on
 * published rows. `clueId` links a placement to its clue bank entry (on a published
 * board it is only provenance) and is null/absent while pending (fromRow, boardDrafts.js).
 * A pending one that was linked before keeps that entry's id in `replacesId` (never stored in the row).
 * @typedef {{
 *   id?: string,
 *   clueCellPos: Pos,
 *   path: Pos[],
 *   snapshot: Snapshot,
 *   clueId?: string | null,
 *   replacesId?: string,
 *   pictureAt?: Pos,
 * }} Placement
 */

/**
 * A placement as stored in a draft row (toRow): the text lives in the clue bank.
 * @typedef {{ clueCellPos: Pos, path: Pos[], clueId?: string, pictureAt?: Pos, image?: string }} StoredPlacement
 */

/**
 * A clue bank entry, as far as the pure modules read it.
 * @typedef {{ id: string, clue: string, answer: string, image?: string | null, archived_at?: string | null,
 *   created_at?: string }} BankEntry
 */

/**
 * A `boards` row as read (select *), as far as fromRow reads it: a draft stores StoredPlacement, a published row
 * has `snapshot` on each.
 * @typedef {Pick<Board, 'id' | 'title' | 'rows' | 'cols' | 'cells'> & {
 *   description?: string | null,
 *   placements?: (StoredPlacement & { snapshot?: Snapshot })[] | null,
 * }} BoardRow
 */

/**
 * A published `boards` row: every placement has its `snapshot`.
 * @typedef {Omit<BoardRow, 'id' | 'placements'> & { placements: Placement[] }} PublishedRow
 */

/**
 * A picture definition as it lies on the board, derived from its placement: 2x2 cells with (r, c) the
 * top-left one (logical). The placement's clue cell is one of them.
 * @typedef {{ r: number, c: number, src: string, alt?: string, placement: Placement }} BoardImage
 */

/**
 * A board as the solver consumes it (analyzeBoard reads `placements`,
 * getCellInfo reads `cells`). `status`/`listed` come from the `boards` row.
 * @typedef {{
 *   id: string,
 *   title: string,
 *   description?: string,
 *   rows: number,
 *   cols: number,
 *   cells: Cell[][],
 *   placements: Placement[],
 *   status?: 'draft' | 'published' | 'removed',
 *   listed?: boolean,
 * }} Board
 */

/**
 * The editor's working copy (fromRow output / toRow input): a Board without
 * server-only columns.
 * @typedef {Pick<Board, 'id' | 'title' | 'description' | 'rows' | 'cols' | 'cells' | 'placements'>} Draft
 */

/** @typedef {'up' | 'down' | 'left' | 'right'} Direction */

/**
 * analyzeBoard output (boardRender.js): lookups keyed by "r,c".
 * @typedef {{
 *   clueCells: Map<string, Placement[]>,
 *   pathCells: Map<string, { placement: Placement, index: number }[]>,
 *   imageCells: Map<string, BoardImage>,
 * }} Analysis
 */

/**
 * One clue in a clue cell, as getCellInfo returns it.
 * @typedef {{ placement: Placement, arrowDirection: Direction, turnDirection: Direction | null }} ClueInfo
 */

/**
 * getCellInfo result.
 * @typedef {{ type: 'block' }
 *   | { type: 'clue', clues: ClueInfo[] }
 *   | { type: 'answer', entries: { placement: Placement, index: number }[] }
 *   | { type: 'image', image: BoardImage, anchor: boolean, clues: ClueInfo[] }
 *   | { type: 'empty' }} CellInfo
 */

/**
 * A validateBoard error or warning. `crossing` is on a crossing-agreement error only: the clashing cell, the letter
 * the issue's placement puts there, and the earlier placement and letter it disagrees with.
 * @typedef {{ rule: string, placementId: string | undefined, message: string,
 *   crossing?: { cell: Pos, letter: string, otherId: string, otherLetter: string }, kept?: boolean }} Issue
 */

/**
 * validateBoard result.
 * @typedef {{ errors: Issue[], warnings: Issue[] }} Validation
 */

/**
 * A failed call, as Supabase or the clue rules report it. `reason` is a clueBankRules.js code.
 * @typedef {{ message: string, code?: string, reason?: string }} AppError
 */

/** The site frame's copy in one language. The Hebrew deck is the source.
 * @typedef {typeof import('./copy/he.js').default} SiteCopy */

/** @typedef {typeof import('./copy/author.he.js').default} AuthorCopy */

/** @typedef {typeof import('./copy/admin.he.js').default} AdminCopy */

/** @typedef {typeof import('./copy/legal.he.js').default} LegalCopy */

export {}
