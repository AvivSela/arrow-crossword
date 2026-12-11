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
 * Frozen clue text. Drafts carry `{ clue, answer }` (fromRow, boardDrafts.js);
 * publish_board adds `length` (= path length).
 * @typedef {{ clue: string, answer: string, length?: number }} Snapshot
 */

/**
 * A placement as the editor and solver see it. `id` ("p1".."pN") exists only on
 * published rows. `clueId` links a placement to its clue bank entry (on a published
 * board it is only provenance) and is null/absent while pending (fromRow, boardDrafts.js).
 * @typedef {{
 *   id?: string,
 *   clueCellPos: Pos,
 *   path: Pos[],
 *   snapshot: Snapshot,
 *   clueId?: string | null,
 * }} Placement
 */

/**
 * A placement as stored in a draft row (toRow): the text lives in the clue bank.
 * @typedef {{ clueCellPos: Pos, path: Pos[], clueId?: string }} StoredPlacement
 */

/**
 * A picture covering 2x2 cells, (r, c) being its top-left one (logical). `src` is a name in the
 * `board-images` bucket, never a URL. Answers start from it as ordinary placements.
 * @typedef {{ r: number, c: number, src: string, alt?: string }} BoardImage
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
 *   images?: BoardImage[],
 *   status?: 'draft' | 'published' | 'removed',
 *   listed?: boolean,
 * }} Board
 */

/**
 * The editor's working copy (fromRow output / toRow input): a Board without
 * server-only columns.
 * @typedef {Pick<Board, 'id' | 'title' | 'description' | 'rows' | 'cols' | 'cells' | 'placements' | 'images'>} Draft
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
 * A validateBoard error or warning.
 * @typedef {{ rule: string, placementId: string | undefined, message: string }} Issue
 */

export {}
