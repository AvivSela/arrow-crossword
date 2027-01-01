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

const MOVE_REFUSALS = {
  blocked: 'moveBlocked',
  onPath: 'moveLetters',
  full: 'moveFull',
  underPicture: 'movePicture',
  noRoom: 'moveNoRoom',
}

const patch = ({ draft, emit }, i, fn) => emit(edits.patchPlacement(draft, i, fn))

function selectionActions(editor) {
  const { draft, setMode, setSel, setSheetOpen, phone, focus } = editor
  const select = (i) => {
    setSel(i)
    if (phone && isEmptySlot(draft.placements[i])) setSheetOpen(true)
  }
  const pickInGrid = (i) => {
    focus.showForm()
    select(i)
  }
  // A clue picked from the validation list: selected, and `cell` (the clue's own by default) is flashed. Not
  // `select`: the picker's sheet would hide the grid.
  const showClue = (i, cell = draft.placements[i].clueCellPos) => {
    focus.showForm()
    setMode('clues')
    setSel(i)
    focus.flashAt(cell)
  }
  return { select, pickInGrid, showClue }
}

function formActions(editor) {
  const { draft, sel, selected, sharedCell, emit, undo, upload, focus, select } = editor
  const { commit, clearErrorAt, onDropClue, setSel } = editor
  const focusSelectedCell = () => focus.focusCell(selected.clueCellPos)
  return {
    editSnapshot(field, text) {
      clearErrorAt(sel)
      // Otherwise committing the same pair again would bring the offer back.
      if (undo.offered?.kind === 'pick' && undo.offered.index === sel) undo.forget()
      patch(editor, sel, (p) => ({ ...unlink(p), snapshot: { ...p.snapshot, [field]: text } }))
    },
    pick(entry) {
      clearErrorAt(sel)
      const picked = edits.pickEntry(draft, sel, entry)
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
      select(sharedCell.find((i) => i !== sel))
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
function moveActions(editor) {
  const { draft, readOnly, undo, focus, setSel, setRefused, a } = editor
  const move = (i, to) => {
    const p = draft.placements[i]
    if (readOnly || edits.samePos(p.clueCellPos, to)) return
    focus.showForm()
    const plan = planMove(draft, i, to)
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
    canMovePicture: (i, anchor) => pictureFits(draft, anchor, i),
    // A picture is named by its top-left cell; its clue cell moves as far as that does.
    movePicture(i, anchor) {
      const { clueCellPos, pictureAt: from } = draft.placements[i]
      move(i, { r: clueCellPos.r + anchor.r - from.r, c: clueCellPos.c + anchor.c - from.c })
    },
  }
}

// A clue appended to the draft, and selected.
function addClue({ draft, sel, emit, undo, focus, setSel }, clueCellPos) {
  const next = edits.addClue(draft, clueCellPos)
  focus.showForm()
  undo.rememberAdd(next.placements.at(-1), sel)
  emit(next)
  setSel(draft.placements.length)
}

function clickCell(editor, r, c) {
  const { draft, mode, sel, selected, closed, readOnly, emit, setRefused, pickInGrid } = editor
  if (readOnly) return
  const decision = clickDecision(draft, { mode, sel, closed }, { r, c })
  if (decision.type === 'toggle') emit(edits.toggleBlock(draft, r, c))
  else if (decision.type === 'select') pickInGrid(decision.index)
  else if (decision.type === 'patch') patch(editor, sel, () => decision.placement)
  else if (decision.type === 'refuse') setRefused({ m: { key: decision.key }, sel, length: selected.path.length })
  else if (decision.type === 'add') addClue(editor, { r, c })
}

// F2 in the grid: to the fields of the clue in this cell, or of the selected one. Not `select`, which would open
// the picker's sheet for an empty slot.
function editClue({ draft, mode, sel, readOnly, focus, setSel }, r, c) {
  if (readOnly || mode !== 'clues') return
  const i = editTarget(draft, sel, { r, c })
  if (i == null) return
  focus.showForm()
  if (i === sel) return focus.focusInput()
  setSel(i)
  focus.focusInputNext()
}

function gridActions(editor) {
  const { draft, readOnly, lastEmitted, emit, undo, focus, setSel, a } = editor
  const canPaint = (r, c) => edits.canPaint(draft, r, c)
  return {
    cluesAt: (r, c) => edits.cluesAt(draft, r, c),
    clickCell: (r, c) => clickCell(editor, r, c),
    editClue: (r, c) => editClue(editor, r, c),
    canPaint,
    paintCells(cells, role) {
      // Not `draft`: several pointer events can arrive before a render.
      const latest = lastEmitted.current
      const next = edits.paint(latest, cells, role, (q) => canPaint(q.r, q.c))
      if (next !== latest) emit(next)
    },
    addSecondClue(pos) {
      if (readOnly) return
      const added = edits.addSecondClue(draft, pos)
      if (added.refused) return
      emit(added.draft)
      focus.showForm()
      setSel(draft.placements.length)
      focus.focusInputNext()
    },
    resize(rows, cols) {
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
  pick({ draft, emit, undo, upload, focus, setMode, setSel }, { index, before }) {
    const back = edits.takeBackPick(draft, index, before)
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
  move({ draft, emit, undo, focus, setMode, setSel }, { index, before }) {
    emit(edits.takeBackMove(draft, index, before))
    undo.forget()
    setMode('clues')
    setSel(index)
    focus.focusCell(before.clueCellPos)
  },
  // A stray tap, taken back: the clue goes, and the one selected before is selected again. Not `select`, which would
  // open the picker's sheet for an empty slot, and focus goes to the tapped cell.
  add({ draft, emit, undo, focus, setMode, setSel }, { index, placement, previous }) {
    emit(edits.deleteClue(draft, index))
    undo.forget()
    setMode('clues')
    setSel(previous)
    focus.focusCell(placement.clueCellPos)
  },
  // A deleted clue comes back whole: path, picture, link and text not yet saved. Not `select`, which would open the
  // picker's sheet for an empty slot, and focus goes to its cell: a picture clue has no text field.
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

function undoActions(editor) {
  const { draft, undo, focus } = editor
  return {
    takeBack: () => takeBackers[undo.offered.kind](editor, undo.offered),
    dismissUndo() {
      const { offered } = undo
      // After a delete, the clue at that index is another one, or none.
      focus.focusCell((offered.kind === 'delete' ? offered.placement : draft.placements[offered.index]).clueCellPos)
      undo.forget()
    },
  }
}

// `editor` holds the draft and its emitters, the selection and its setters, and the editor's other hooks.
export function useEditorActions(editor) {
  const a = useAuthorCopy().editor
  const { mode, sel, selected } = editor
  const [refused, setRefused] = useState(null) // { m, sel, length }: why, and the clue and path length it was said at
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
