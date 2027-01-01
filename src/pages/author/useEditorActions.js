// @ts-check
// What the board editor does on a click, a pick, a move, a resize, a delete or an undo: the decision comes from
// cellClick.js, moveClue.js or boardEdits.js, and this applies it to the draft, the selection and the focus
// (useEditorFocus.js). Also why the last click or move was refused.

import { useState } from 'react'
import { isEmptySlot } from '../../clueBankRules'
import { unlink } from '../../boardDrafts'
import * as edits from './boardEdits'
import { clickDecision, editTarget } from './cellClick'
import { planMove } from './moveClue'
import { pictureFits } from './pictureArea'
import { useAuthorCopy } from './authorCopy'

/** @import { AuthorCopy, BankEntry, Draft, Placement, Pos } from '../../types.js' */
/** @import { DropClue } from './useClueCommit.js' */
/** @import { EditorFocus } from './useEditorFocus.js' */
/** @import { DraftChange, EditorMode } from './useEditorSelection.js' */
/** @import { EditorUndo, UndoOffer } from './useEditorUndo.js' */
/** @import { ExtendPath } from './useExtendPath.js' */
/** @import { PictureUploadState } from './usePictureUpload.js' */

/**
 * @template {UndoOffer['kind']} K
 * @typedef {Extract<UndoOffer, { kind: K }>} Offer
 */

const MOVE_REFUSALS = {
  blocked: 'moveBlocked',
  onPath: 'moveLetters',
  full: 'moveFull',
  underPicture: 'movePicture',
  noRoom: 'moveNoRoom',
}

/**
 * @typedef {{
 *   draft: Draft,
 *   mode: EditorMode,
 *   sel: number | null,
 *   selected: Placement | null,
 *   sharedCell: number[],
 *   closed: boolean,
 *   readOnly: boolean,
 *   phone: boolean,
 *   lastEmitted: { current: Draft },
 *   emit: DraftChange,
 *   undo: EditorUndo,
 *   upload: Pick<PictureUploadState, 'noRoom' | 'setMessage'>,
 *   extend: Pick<ExtendPath, 'reset'>,
 *   focus: Omit<EditorFocus, 'refs'>,
 *   commit: (i: number) => unknown,
 *   clearErrorAt: (i: number) => void,
 *   onDropClue?: DropClue,
 *   setMode: (mode: EditorMode) => void,
 *   setSel: (i: number | null) => void,
 *   setSheetOpen: (open: boolean) => void,
 * }} EditorActionsOptions
 * @typedef {EditorActionsOptions & { setRefused: (refused: Refusal | null) => void, a: AuthorCopy['editor'] }} Editor
 * @typedef {Editor & ReturnType<typeof selectionActions>} FullEditor
 * @typedef {{ m: { key: string }, sel: number | null, length: number | undefined }} Refusal
 */
/**
 * A producer's union with the other members' keys declared absent, so that a truthiness test narrows it.
 * @template T
 * @template {PropertyKey} [K=T extends unknown ? keyof T : never]
 * @typedef {T extends unknown ? T & Partial<Record<Exclude<K, keyof T>, undefined>> : never} Narrowable
 */

/** @typedef {Narrowable<{ placement: Placement, clearsPath?: boolean } | { refused: keyof typeof MOVE_REFUSALS }>} MovePlan */

/** @type {(editor: Editor, i: number, fn: (p: Placement) => Placement) => unknown} */
const patch = ({ draft, emit }, i, fn) => emit(edits.patchPlacement(draft, i, fn))

/** @param {Editor} editor */
function selectionActions(editor) {
  const { draft, setMode, setSel, setSheetOpen, phone, focus } = editor
  const select = (/** @type {number} */ i) => {
    setSel(i)
    if (phone && isEmptySlot(draft.placements[i])) setSheetOpen(true)
  }
  const pickInGrid = (/** @type {number} */ i) => {
    focus.showForm()
    select(i)
  }
  // A clue picked from the validation list: selected, and `cell` (the clue's own by default) is flashed. Not
  // `select`: the picker's sheet would hide the grid.
  const showClue = (/** @type {number} */ i, cell = draft.placements[i].clueCellPos) => {
    focus.showForm()
    setMode('clues')
    setSel(i)
    focus.flashAt(cell)
  }
  return { select, pickInGrid, showClue }
}

/** @param {FullEditor} editor */
function formActions(editor) {
  // Only the clue form calls these, and it shows for a selected clue.
  const withSelection = /** @type {FullEditor & { sel: number, selected: Placement }} */ (editor)
  const { draft, sel, selected, sharedCell, emit, undo, upload, focus, select } = withSelection
  const { commit, clearErrorAt, onDropClue, setSel } = editor
  const focusSelectedCell = () => focus.focusCell(selected.clueCellPos)
  return {
    editSnapshot(/** @type {'clue' | 'answer'} */ field, /** @type {string} */ text) {
      clearErrorAt(sel)
      // Otherwise committing the same pair again would bring the offer back.
      if (undo.offered?.kind === 'pick' && undo.offered.index === sel) undo.forget()
      patch(editor, sel, (p) => ({ ...unlink(p), snapshot: { ...p.snapshot, [field]: text } }))
    },
    pick(/** @type {BankEntry} */ entry) {
      clearErrorAt(sel)
      const picked = /** @type {Narrowable<ReturnType<typeof edits.pickEntry>>} */ (edits.pickEntry(draft, sel, entry))
      if (picked.refused) return upload.noRoom()
      upload.setMessage(null)
      undo.rememberPick(sel, entry)
      emit(picked.draft)
      if (picked.replaced != null) onDropClue?.(picked.replaced)
    },
    removePicture() {
      clearErrorAt(sel)
      upload.setMessage(null)
      emit(edits.removePicture(draft, sel))
    },
    clearPath: () => patch(editor, sel, (p) => ({ ...p, path: [] })),
    remove() {
      undo.rememberDelete(sel)
      focus.focusUndoNext()
      // The Undo button is fixed to the screen, so focusing it does not bring the grid back into view.
      focus.revealCell(selected.clueCellPos)
      emit(edits.deleteClue(draft, sel))
      setSel(null)
    },
    otherClue() {
      focus.focusOtherClueNext()
      // The button shows only where the cell has another clue.
      select(/** @type {number} */ (sharedCell.find((i) => i !== sel)))
    },
    // The clue form holds focus when "Done" closes it: hand focus back to the clue's cell.
    focusSelectedCell,
    done() {
      // Retries a save that failed: the fields may not hold focus to leave.
      commit(sel)
      focusSelectedCell()
      setSel(null)
    },
  }
}

// A clue moved by dragging, or a picture by dragging or its buttons (see planMove for what happens to the path).
/** @param {FullEditor} editor */
function moveActions(editor) {
  const { draft, readOnly, undo, focus, setSel, setRefused, a } = editor
  const move = (/** @type {number} */ i, /** @type {Pos} */ to) => {
    const p = draft.placements[i]
    if (readOnly || edits.samePos(p.clueCellPos, to)) return
    focus.showForm()
    // A refusal is a restoreProblems name or `noRoom`, never empty.
    const plan = /** @type {MovePlan} */ (planMove(draft, i, to))
    if (plan.refused) {
      setSel(i)
      setRefused({ m: { key: MOVE_REFUSALS[plan.refused] }, sel: i, length: p.path.length })
      return
    }
    // Ask first, as resize does: the path would have to be drawn again.
    if (plan.clearsPath && !window.confirm(a.confirmClearPath)) return
    undo.rememberMove(i, plan.placement)
    setRefused(null)
    patch(editor, i, () => plan.placement)
    setSel(i)
  }
  return {
    move,
    canMovePicture: (/** @type {number} */ i, /** @type {Pos} */ anchor) => pictureFits(draft, anchor, i),
    // A picture is named by its top-left cell; its clue cell moves as far as that does.
    movePicture(/** @type {number} */ i, /** @type {Pos} */ anchor) {
      // Only a picture is moved this way, so it has `pictureAt`.
      const { clueCellPos, pictureAt: from } = /** @type {Placement & { pictureAt: Pos }} */ (draft.placements[i])
      move(i, { r: clueCellPos.r + anchor.r - from.r, c: clueCellPos.c + anchor.c - from.c })
    },
  }
}

/**
 * @param {Editor} editor
 * @param {Pos} clueCellPos
 */
function addClue({ draft, sel, emit, undo, focus, setSel }, clueCellPos) {
  const next = edits.addClue(draft, clueCellPos)
  focus.showForm()
  undo.rememberAdd(/** @type {Placement} */ (next.placements.at(-1)), sel)
  emit(next)
  setSel(draft.placements.length)
}

/**
 * @param {FullEditor} editor
 * @param {number} r
 * @param {number} c
 */
function clickCell(editor, r, c) {
  const { draft, mode, sel, selected, closed, readOnly, emit, setRefused, pickInGrid } = editor
  if (readOnly) return
  const decision = clickDecision(draft, { mode, sel, closed }, { r, c })
  if (decision.type === 'toggle') emit(edits.toggleBlock(draft, r, c))
  else if (decision.type === 'select') pickInGrid(decision.index)
  // `patch` and `refuse` are decisions about the selected clue's path.
  else if (decision.type === 'patch') patch(editor, /** @type {number} */ (sel), () => decision.placement)
  else if (decision.type === 'refuse')
    setRefused({ m: { key: decision.key }, sel, length: /** @type {Placement} */ (selected).path.length })
  else if (decision.type === 'add') addClue(editor, { r, c })
}

// F2 in the grid: to the fields of the clue in this cell, or of the selected one. Not `select`, which would open
// the picker's sheet for an empty slot.
/**
 * @param {Editor} editor
 * @param {number} r
 * @param {number} c
 */
function editClue({ draft, mode, sel, readOnly, focus, setSel }, r, c) {
  if (readOnly || mode !== 'clues') return
  const i = editTarget(draft, sel, { r, c })
  if (i == null) return
  focus.showForm()
  if (i === sel) return focus.focusInput()
  setSel(i)
  focus.focusInputNext()
}

/** @param {FullEditor} editor */
function gridActions(editor) {
  const { draft, readOnly, lastEmitted, emit, undo, focus, setSel, a } = editor
  const canPaint = (/** @type {number} */ r, /** @type {number} */ c) => edits.canPaint(draft, r, c)
  return {
    cluesAt: (/** @type {number} */ r, /** @type {number} */ c) => edits.cluesAt(draft, r, c),
    clickCell: (/** @type {number} */ r, /** @type {number} */ c) => clickCell(editor, r, c),
    editClue: (/** @type {number} */ r, /** @type {number} */ c) => editClue(editor, r, c),
    canPaint,
    paintCells(/** @type {Pos[]} */ cells, /** @type {'open' | 'block'} */ role) {
      // Not `draft`: several pointer events can arrive before a render.
      const latest = lastEmitted.current
      const next = edits.paint(latest, cells, role, (q) => canPaint(q.r, q.c))
      if (next !== latest) emit(next)
    },
    addSecondClue(/** @type {Pos} */ pos) {
      if (readOnly) return
      const added = /** @type {Narrowable<ReturnType<typeof edits.addSecondClue>>} */ (edits.addSecondClue(draft, pos))
      if (added.refused) return
      emit(added.draft)
      focus.showForm()
      setSel(draft.placements.length)
      focus.focusInputNext()
    },
    resize(/** @type {number} */ rows, /** @type {number} */ cols) {
      // A size is applied on blur, which disabling a focused field may fire.
      if (readOnly) return false
      const resized = edits.resize(draft, rows, cols)
      // Autosave follows and restoring the size does not bring the clues back, so ask first.
      if (resized.dropped > 0 && !window.confirm(a.confirmShrink(resized.dropped))) return false
      emit(resized.draft)
      setSel(null)
      undo.forget() // placement indexes may have shifted
    },
  }
}

// Taking back each kind of offer (useEditorUndo.js).
const takeBackers = {
  /**
   * @param {FullEditor} editor
   * @param {Offer<'pick'>} offer
   */
  pick({ draft, emit, undo, upload, focus, setMode, setSel }, { index, before }) {
    const back = /** @type {Narrowable<ReturnType<typeof edits.takeBackPick>>} */ (
      edits.takeBackPick(draft, index, before)
    )
    if (back.refused) {
      undo.forget()
      return upload.noRoom()
    }
    emit(back.draft)
    undo.forget()
    setMode('clues')
    setSel(index)
    focus.focusInputNext()
  },
  /**
   * @param {FullEditor} editor
   * @param {Offer<'move'>} offer
   */
  move({ draft, emit, undo, focus, setMode, setSel }, { index, before }) {
    emit(edits.takeBackMove(draft, index, before))
    undo.forget()
    setMode('clues')
    setSel(index)
    focus.focusCell(before.clueCellPos)
  },
  // A stray tap, taken back: the clue goes, and the one selected before is selected again. Not `select`, which would
  // open the picker's sheet for an empty slot, and focus goes to the tapped cell.
  /**
   * @param {FullEditor} editor
   * @param {Offer<'add'>} offer
   */
  add({ draft, emit, undo, focus, setMode, setSel }, { index, placement, previous }) {
    emit(edits.deleteClue(draft, index))
    undo.forget()
    setMode('clues')
    setSel(previous)
    focus.focusCell(placement.clueCellPos)
  },
  // A deleted clue comes back whole: path, picture, link and text not yet saved. Not `select`, which would open the
  // picker's sheet for an empty slot, and focus goes to its cell: a picture clue has no text field.
  /**
   * @param {FullEditor} editor
   * @param {Offer<'delete'>} offer
   */
  delete({ draft, emit, undo, extend, focus, commit, setMode, setSel }, { index, placement }) {
    emit(edits.insertClue(draft, index, placement))
    undo.forget()
    setMode('clues')
    setSel(index)
    extend.reset() // the same index may now name another clue
    focus.focusCell(placement.clueCellPos)
    // Links a clue whose bank save finished while it was gone.
    commit(index)
  },
}

/** @param {FullEditor} editor */
function undoActions(editor) {
  const { draft, undo, focus } = editor
  // Both are called from the toast, which shows only while there is an offer.
  const shown = /** @type {{ offered: UndoOffer }} */ (undo)
  return {
    // The entry for a kind takes that kind's offer.
    takeBack: () =>
      /** @type {(editor: FullEditor, offer: UndoOffer) => void} */ (takeBackers[shown.offered.kind])(
        editor,
        shown.offered
      ),
    dismissUndo() {
      const { offered } = shown
      // After a delete, the clue at that index is another one, or none.
      focus.focusCell((offered.kind === 'delete' ? offered.placement : draft.placements[offered.index]).clueCellPos)
      undo.forget()
    },
  }
}

// `editor` holds the draft and its emitters, the selection and its setters, and the editor's other hooks.
/** @param {EditorActionsOptions} editor */
export function useEditorActions(editor) {
  const a = useAuthorCopy().editor
  const { mode, sel, selected } = editor
  // Why, and the clue and path length it was said at.
  const [refused, setRefused] = useState(/** @type {Refusal | null} */ (null))
  // Shown until the path changes, another clue is selected or the mode changes, and then forgotten.
  const refusalStands = mode === 'clues' && refused?.sel === sel && refused.length === selected?.path.length
  if (refused && !refusalStands) setRefused(null)

  const base = { ...editor, setRefused, a }
  const selection = selectionActions(base)
  const all = { ...base, ...selection }
  return {
    refusal: refusalStands ? refused.m : null,
    ...selection,
    ...formActions(all),
    ...moveActions(all),
    ...gridActions(all),
    ...undoActions(all),
  }
}

/** @typedef {ReturnType<typeof useEditorActions>} EditorActions */
