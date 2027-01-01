// @ts-check
// The database as supabase-js sees it, written by hand from supabase/migrations/ (no runtime code): change it
// with the SQL. Insert and Update list only the columns the API roles are granted.

/** @import { Cell, Snapshot, StoredPlacement } from './types.js' */

/**
 * A draft stores StoredPlacement; publish_board adds `id` and `snapshot`, making each a Placement.
 * @typedef {StoredPlacement & { id?: string, snapshot?: Snapshot }} PlacementJson
 */

/** @typedef {'draft' | 'published' | 'removed'} BoardStatus */

/**
 * @typedef {{
 *   id: string,
 *   title: string,
 *   description: string,
 *   status: BoardStatus,
 *   rows: number,
 *   cols: number,
 *   cells: Cell[][],
 *   placements: PlacementJson[],
 *   listed: boolean,
 *   owner_id: string | null,
 *   created_at: string,
 *   updated_at: string,
 *   published_at: string | null,
 *   reviewed_at: string | null,
 * }} BoardsRow
 */

/** @typedef {Pick<BoardsRow, 'title' | 'rows' | 'cols' | 'cells' | 'placements'> & { description?: string }} BoardsInsert */

/**
 * @typedef {{
 *   id: string,
 *   clue: string,
 *   answer: string,
 *   length: number,
 *   tags: string[],
 *   image: string | null,
 *   owner_id: string,
 *   created_at: string,
 *   updated_at: string,
 *   archived_at: string | null,
 * }} ClueBankRow
 */

/** @typedef {{ clue: string, answer: string, image?: string | null, archived_at?: string | null }} ClueBankInsert */

/** @typedef {{ clue?: string, archived_at?: string | null }} ClueBankUpdate */

/** @typedef {{ user_id: string, board_id: string, created_at: string }} BoardLikesRow */

/**
 * The maps are keyed by "r,c".
 * @typedef {{
 *   id: string,
 *   board_id: string | null,
 *   filled_cells: Record<string, string>,
 *   pencil_cells: Record<string, string>,
 *   checked_cells: Record<string, boolean>,
 *   revealed_cells: Record<string, boolean>,
 *   revision: number,
 *   created_at: string,
 *   updated_at: string,
 *   last_active_at: string,
 *   completed_at: string | null,
 * }} SessionRow
 */

/** @typedef {{ id?: string, board_id: string, filled_cells?: Record<string, never> }} SessionInsert */

/**
 * A foreign key to `boards.id`, which embedded selects follow.
 * @template {string} Name
 * @typedef {{
 *   foreignKeyName: Name,
 *   columns: ['board_id'],
 *   isOneToOne: false,
 *   referencedRelation: 'boards',
 *   referencedColumns: ['id'],
 * }} BoardKey
 */

/**
 * @typedef {{
 *   boards: { Row: BoardsRow, Insert: BoardsInsert, Update: Partial<BoardsInsert>, Relationships: [] },
 *   clue_bank: { Row: ClueBankRow, Insert: ClueBankInsert, Update: ClueBankUpdate, Relationships: [] },
 *   removed_clues: {
 *     Row: { id: string, owner_id: string, answer: string, created_at: string },
 *     Insert: Record<PropertyKey, never>,
 *     Update: Record<PropertyKey, never>,
 *     Relationships: [],
 *   },
 *   board_likes: {
 *     Row: BoardLikesRow,
 *     Insert: { board_id: string },
 *     Update: Record<string, never>,
 *     Relationships: [BoardKey<'board_likes_board_id_fkey'>],
 *   },
 *   solver_sessions: {
 *     Row: SessionRow,
 *     Insert: SessionInsert,
 *     Update: Record<string, never>,
 *     Relationships: [BoardKey<'solver_sessions_board_id_fkey'>],
 *   },
 * }} Tables
 */

/**
 * A row of admin_boards().
 * @typedef {Pick<BoardsRow, 'id' | 'title' | 'description' | 'rows' | 'cols' | 'listed' | 'published_at'
 *   | 'reviewed_at' | 'updated_at' | 'placements'> & {
 *   status: Exclude<BoardStatus, 'draft'>,
 *   owner_short: string | null,
 *   owner_name: string | null,
 *   owner_email: string | null,
 * }} AdminBoardRow
 */

/**
 * A row of admin_picture_stats().
 * @typedef {{ owner_short: string, pictures: number, bytes: number, owner_name: string | null,
 *   owner_email: string | null }} PictureStatsRow
 */

/**
 * A row of admin_pictures(). `boards` leaves drafts out; `drafts` counts them.
 * @typedef {{
 *   name: string,
 *   size: number,
 *   created_at: string,
 *   owner_short: string,
 *   boards: { id: string, title: string, status: Exclude<BoardStatus, 'draft'> }[],
 *   clues: number,
 *   owner_name: string | null,
 *   owner_email: string | null,
 *   drafts: number,
 * }} AdminPictureRow
 */

/** @typedef {{ p_session_id: string, p_key: string, p_letter: string }} CellArgs */

/**
 * The functions the app calls.
 * @typedef {{
 *   get_session: {
 *     Args: { p_session_id: string },
 *     Returns: SessionRow[],
 *     SetofOptions: { from: '*', to: 'solver_sessions', isOneToOne: false, isSetofReturn: true },
 *   },
 *   set_cell: { Args: CellArgs, Returns: undefined },
 *   set_pencil_cell: { Args: CellArgs, Returns: undefined },
 *   reveal_cell: { Args: CellArgs, Returns: undefined },
 *   set_checked_cells: { Args: { p_session_id: string, p_keys: string[], p_scope: string[] }, Returns: undefined },
 *   mark_completed: { Args: { p_session_id: string }, Returns: undefined },
 *   publish_board: { Args: { p_board_id: string }, Returns: undefined },
 *   refresh_snapshot: { Args: { p_board_id: string, p_placement_id: string }, Returns: undefined },
 *   set_board_text: { Args: { p_board_id: string, p_title: string, p_description: string }, Returns: undefined },
 *   admin_boards: { Args: Record<PropertyKey, never>, Returns: AdminBoardRow[] },
 *   admin_moderate: {
 *     Args: { p_board_id: string, p_action: 'list' | 'unlist' | 'remove', p_seen_updated_at: string },
 *     Returns: undefined,
 *   },
 *   admin_picture_stats: { Args: Record<PropertyKey, never>, Returns: PictureStatsRow[] },
 *   admin_pictures: {
 *     Args: { p_unused?: boolean, p_owner_short?: string | null, p_after_created?: string | null,
 *       p_after_name?: string | null },
 *     Returns: AdminPictureRow[],
 *   },
 *   admin_take_down_picture: { Args: { p_name: string }, Returns: { boards: number, clues: number }[] },
 *   admin_log_picture_removals: { Args: { p_names: string[] }, Returns: number },
 * }} Functions
 */

/** @typedef {{ public: { Tables: Tables, Views: { [_ in never]: never }, Functions: Functions } }} Database */

export {}
