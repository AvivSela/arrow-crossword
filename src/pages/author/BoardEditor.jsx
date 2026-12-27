// The board editing UI: grid, mode toggle, size/id/title/description fields, clue form and
// the live validation list. Controlled: `value` is the draft object and
// `onChange(nextDraft)` replaces it. It knows nothing about storage, routing or
// files; the page around it owns those. `children` render under the validation
// list (the page puts its action buttons there) and `notice` renders above the grid
// (the page's save state and way back). `readOnly` still draws the grid and the
// validation list but disables every editing control and click handler. `textFields`
// replaces the title and description fields (a published board's owner can still edit those).
// `fixedId` leaves out the board id field, for a page whose board already has its id.
// Optional clue bank props (the server-backed draft page passes them, /author/local does not):
// `bank` (rows { id, clue, answer, archived_at }) enables the picker, `onCommitClue({ clue, answer })`
// (async, resolves { data: row } or { error }) saves a typed pair to the bank, and `requireClueId`
// makes an uncommitted placement a validation error. `onDropClue(id)` hears of an entry that a commit or a pick replaced.
// `lastUsed` (clue id -> timestamp) ranks the picker.
// Without them it edits plain snapshots. `onUploadImage(file)` (async, resolves { data: src } or { error })
// lets a definition be a picture, and `onUploading(busy)` reports an upload in progress. `onPending(ids)` reports the clues that are still being edited or
// saved, which are not errors yet. `missingPictures` is the
// set of picture names that have no file.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  analyzeBoard,
  cellKey,
  getCellInfo,
  gridPattern,
  imageCells,
  isAdjacent,
  MAX_CLUES_PER_CELL,
  MAX_SIZE,
  pictureAt,
  pictures,
} from '../../boardRender'
import { allowedNext } from '../../pathRules'
import { validateBoard } from '../../validateBoard'
import { toBoardRow } from '../../boardSql'
import { checkClueInput, isEmptySlot, pairKey, readyToSave, slotCounts } from '../../clueBankRules'
import { heldClueId, link, unlink } from '../../boardDrafts'
import { blankCells } from './boardCells'
import BoardTextFields from './BoardTextFields'
import { useAuthorCopy } from './authorCopy'
import { toMessage } from './messages'
import { BTN_GHOST } from './ui'
import { cx } from '../../cx'
import ClueForm from './ClueForm'
import EditorGrid from './EditorGrid'
import PictureUpload from './PictureUpload'
import { pictureFits, pictureArea } from './pictureArea'
import { usePictureUpload } from './usePictureUpload'
import SizeInput from './SizeInput'
import Msg from './Msg'
import UndoToast from './UndoToast'
import { useEditorUndo } from './useEditorUndo'
import { useMediaQuery } from './useMediaQuery'
import ValidationList from './ValidationList'
import { withClueRequirement, withMissingPictures, withoutEditing } from './requireClue'
import { DocumentTitle } from '../../useDocumentTitle'

const samePos = (a, b) => a.r === b.r && a.c === b.c
const NONE_MISSING = new Set()

// Names a bank save by its text: a clue's place in the list shifts on delete, resize and undo.
const entryKey = (snapshot) => {
  const ok = checkClueInput(snapshot)
  return ok.error ? null : pairKey(ok)
}

export default function BoardEditor({
  value: draft,
  onChange,
  readOnly = false,
  fixedId = false,
  bank,
  lastUsed,
  onCommitClue,
  onDropClue,
  onUploadImage,
  onUploading,
  onPending,
  missingPictures = NONE_MISSING,
  requireClueId = false,
  notice,
  textFields,
  children,
}) {
  const a = useAuthorCopy().editor
  const [mode, setMode] = useState('clues')
  const [sel, setSel] = useState(null) // index into draft.placements
  // On phones the picker is a sheet that opens on demand; selecting an empty slot is one way.
  const phone = useMediaQuery('(max-width: 640px)')
  const [sheetOpen, setSheetOpen] = useState(false)
  if (sheetOpen && !phone) setSheetOpen(false)

  const lastEmitted = useRef(draft)
  const undo = useEditorUndo(draft)
  const forgetUndo = undo.forget
  const emit = (next) => {
    lastEmitted.current = next
    return onChange(next)
  }

  // Typing in the clue form unlinks the placement (it becomes pending); pressing Enter or "Done", or focus leaving
  // the fields and picker, commits the pair to the bank and links it, once the answer fits (`readyToSave`). The
  // commit applies to the unlinked placements that still hold that text.
  // Only the forms of clues with that text show its state.
  const [commitErrors, setCommitErrors] = useState({}) // pair key -> why its last commit failed
  const [committing, setCommitting] = useState([]) // pair keys with a commit in flight
  const inFlight = useRef(new Set())
  const clearError = (key) => setCommitErrors(({ [key]: _, ...others }) => others)
  const clearErrorAt = (i) => clearError(entryKey(draft.placements[i].snapshot))
  const editSnapshot = (i, field, text) => {
    clearErrorAt(i)
    // Otherwise committing the same pair again would bring the offer back.
    if (undo.offered?.kind === 'pick' && undo.offered.index === i) forgetUndo()
    patch(i, (p) => ({ ...unlink(p), snapshot: { ...p.snapshot, [field]: text } }))
  }
  // A bank entry brings its definition: a picture needs room around the clue cell, text gives the room back.
  const pick = (i, entry) => {
    clearErrorAt(i)
    const { pictureAt: at, ...rest } = draft.placements[i]
    const replaced = heldClueId(rest)
    const area = entry.image ? (at ?? pictureArea(draft, i)) : null
    if (entry.image && !area) return upload.noRoom()
    upload.setMessage(null)
    undo.rememberPick(i, entry)
    patch(i, () => link({ ...rest, ...(area && { pictureAt: area }) }, entry))
    if (replaced != null && replaced !== entry.id) onDropClue?.(replaced)
  }
  async function commit(i) {
    // Not `draft`: closing the picker's sheet can commit right after a pick, before the next render.
    const { placements } = lastEmitted.current
    const p = placements[i]
    if (readOnly || !onCommitClue || !p || p.clueId != null || !readyToSave(placements, i)) return
    const key = entryKey(p.snapshot)
    if (inFlight.current.has(key)) return
    inFlight.current.add(key)
    setCommitting([...inFlight.current])
    clearError(key)
    const { clue, answer, image } = checkClueInput(p.snapshot)
    const { data, error } = await onCommitClue({ clue, answer, ...(image && { image }) })
    inFlight.current.delete(key)
    setCommitting([...inFlight.current])
    if (error) {
      const why = toMessage(error)
      setCommitErrors((all) => ({ ...all, [key]: why }))
      return why
    }
    const latest = lastEmitted.current
    const waiting = (q) => q.clueId == null && entryKey(q.snapshot) === key
    const linked = latest.placements.filter(waiting)
    // Edited or deleted while the save was on its way: nothing wants this entry.
    if (linked.length === 0) return onDropClue?.(data.id)
    emit({ ...latest, placements: latest.placements.map((q) => (waiting(q) ? link(q, data) : q)) })
    linked.forEach(({ replacesId }) => replacesId != null && replacesId !== data.id && onDropClue?.(replacesId))
  }

  // The selection indexes into this draft's placements, so drop it when the draft
  // is replaced from outside (import, new board) rather than by our own edits.
  useEffect(() => {
    const replaced = draft !== lastEmitted.current
    lastEmitted.current = draft
    if (!replaced) return
    setSel(null)
    forgetUndo()
  }, [draft, forgetUndo])

  // A clue may get its path after its fields were left, and a restored copy's fields never had focus: save every
  // pending clue that fits, except the one being edited. A failed save waits for a new text, or for "Done". A clue
  // untouched since opening is left alone: an import leaves the description of a missing picture pending, and it is
  // not a clue until the author says so.
  const opened = useRef(draft)
  useEffect(() => {
    lastEmitted.current.placements.forEach((p, i) => {
      const skip = (mode === 'clues' && i === sel) || opened.current.placements.includes(p)
      if (!skip && !commitErrors[entryKey(p.snapshot)]) commit(i)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- not a retry whenever an error or the props change
  }, [draft, sel, mode])

  // The answer may be typed already, and no field loses focus to save it.
  const upload = usePictureUpload({
    boardId: draft.id,
    latest: lastEmitted,
    emit,
    onUploadImage,
    onPlaced: commit,
  })
  const { uploading } = upload
  useEffect(() => onUploading?.(uploading), [uploading, onUploading])

  const { rows, cols } = draft
  const board = useMemo(() => toBoardRow(draft), [draft])
  // The clue in the open form and those on their way to the bank, unless their save failed. Joined into a string,
  // so that the list changes only with its content.
  const pendingIds = draft.placements
    .flatMap((p, i) => {
      if (p.clueId != null) return []
      const key = entryKey(p.snapshot)
      const busy = (!readOnly && mode === 'clues' && i === sel) || committing.includes(key)
      return busy && !commitErrors[key] ? [board.placements[i].id] : []
    })
    .join()
  const pending = useMemo(() => (pendingIds ? pendingIds.split(',') : []), [pendingIds])
  // Before paint: the page would otherwise show the error for a moment.
  useLayoutEffect(() => onPending?.(pending), [pending, onPending])
  const { errors, warnings } = useMemo(() => {
    const result = withClueRequirement(validateBoard(board, { requireClueId }), board)
    return withoutEditing(withMissingPictures(result, board, missingPictures), pending)
  }, [board, requireClueId, missingPictures, pending])

  // analyzeBoard/getCellInfo throw on malformed data (e.g. an imported board),
  // so fall back to a plain grid. Placements without a path yet are drawn by hand.
  const { analysis, renderBoard } = useMemo(() => {
    const withPath = { ...board, placements: board.placements.filter((p) => p.path.length > 0) }
    try {
      const a = analyzeBoard(withPath)
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) getCellInfo(withPath, a, r, c, { rtl: true })
      return { analysis: a, renderBoard: withPath }
    } catch {
      return { analysis: null, renderBoard: withPath }
    }
  }, [board, rows, cols])

  const pathKeys = useMemo(
    () => new Set(board.placements.flatMap((p) => p.path.map((q) => cellKey(q.r, q.c)))),
    [board]
  )
  const pictureKeys = useMemo(
    () => new Set(pictures(draft.placements).flatMap((image) => imageCells(image).map((q) => cellKey(q.r, q.c)))),
    [draft.placements]
  )
  const counts = useMemo(
    () => (bank && !readOnly ? slotCounts(bank, draft.placements) : undefined),
    [bank, readOnly, draft.placements]
  )
  const selected = sel != null ? draft.placements[sel] : null
  const selKey = selected && entryKey(selected.snapshot)
  // Where the selected clue's path may go next (shown on the grid and enforced on click).
  const nextKeys = useMemo(() => {
    if (!selected) return new Set()
    // A picture's path may start beside any of its cells.
    const starts =
      selected.pictureAt && selected.path.length === 0 ? imageCells(selected.pictureAt) : [selected.clueCellPos]
    return new Set(starts.flatMap((from) => allowedNext(from, selected.path)).map((q) => cellKey(q.r, q.c)))
  }, [selected])
  const [pathNotice, setPathNotice] = useState(null) // { sel, length }: the clue and path length a click was refused at
  // Shown until the path changes, another clue is selected or the mode changes.
  const showNotice = mode === 'clues' && pathNotice?.sel === sel && pathNotice.length === selected?.path.length
  const selPathOrder = useMemo(
    () => new Map((selected?.path ?? []).map((q, i) => [cellKey(q.r, q.c), i + 1])),
    [selected]
  )

  // Memoized for the picker, which recomputes its list when either changes.
  const pattern = useMemo(() => (selected ? gridPattern(draft.placements, sel) : []), [selected, draft.placements, sel])
  const usedHere = useMemo(
    () => new Set(draft.placements.flatMap((p, i) => (i !== sel && p.clueId != null ? [p.clueId] : []))),
    [draft.placements, sel]
  )

  const cluesAt = (r, c) => draft.placements.flatMap((p, i) => (samePos(p.clueCellPos, { r, c }) ? [i] : []))
  const sharedCell = selected ? cluesAt(selected.clueCellPos.r, selected.clueCellPos.c) : []
  const patch = (i, fn) => emit({ ...draft, placements: draft.placements.map((p, j) => (j === i ? fn(p) : p)) })

  const select = (i) => {
    setSel(i)
    if (phone && isEmptySlot(draft.placements[i])) setSheetOpen(true)
  }

  // A clue appended to the draft, and selected.
  const addClue = (clueCellPos) => {
    emit({
      ...draft,
      placements: [...draft.placements, { clueCellPos, path: [], snapshot: { clue: '', answer: '' } }],
    })
    setSel(draft.placements.length)
  }

  function clickCell(r, c) {
    if (readOnly) return
    if (mode === 'cells') {
      // A picture needs its four cells open; blocking one would only break it.
      if (pictureKeys.has(cellKey(r, c)) && draft.cells[r][c].role !== 'block') return
      emit({
        ...draft,
        cells: draft.cells.map((row, rr) =>
          row.map((cell, cc) => (rr === r && cc === c ? { role: cell.role === 'block' ? 'open' : 'block' } : cell))
        ),
      })
      return
    }
    if (draft.cells[r][c].role === 'block') return

    const image = pictureAt(draft.placements, r, c)
    if (image) return select(draft.placements.indexOf(image.placement))

    const here = cluesAt(r, c)
    if (selected) {
      const free = here.length === 0 && !pictureKeys.has(cellKey(r, c))
      // A picture's path may start beside any of its cells.
      if (selected.pictureAt && selected.path.length === 0 && free) {
        const start = imageCells(selected.pictureAt).find((q) => isAdjacent(q, { r, c }))
        if (start) {
          patch(sel, (p) => ({ ...p, clueCellPos: start, path: [{ r, c }] }))
          return
        }
      }
      const last = selected.path[selected.path.length - 1]
      if (last && samePos(last, { r, c })) {
        patch(sel, (p) => ({ ...p, path: p.path.slice(0, -1) }))
        return
      }
      const from = last ?? selected.clueCellPos
      if (isAdjacent(from, { r, c }) && !selected.path.some((q) => samePos(q, { r, c })) && free) {
        if (nextKeys.has(cellKey(r, c))) {
          setPathNotice(null)
          patch(sel, (p) => ({ ...p, path: [...p.path, { r, c }] }))
        } else {
          setPathNotice({ sel, length: selected.path.length })
        }
        return
      }
    }
    if (here.length > 0) {
      select(here.length > 1 && here[0] === sel ? here[1] : here[0])
      return
    }
    if (!pathKeys.has(cellKey(r, c))) addClue({ r, c })
  }

  // F2 in the grid: to the fields of the clue in this cell, or of the selected one. Not `select`, which would open
  // the picker's sheet for an empty slot.
  function editClue(r, c) {
    if (readOnly || mode !== 'clues') return
    const image = pictureAt(draft.placements, r, c)
    const here = image ? [draft.placements.indexOf(image.placement)] : cluesAt(r, c)
    const i = here.length === 0 || here.includes(sel) ? sel : here[0]
    if (i == null) return
    if (i === sel) return clueInput.current.focus()
    setSel(i)
    focusClueInput.current = true
  }

  // Drag a clue to another cell. The target must be an open cell outside every
  // path with room for one more clue. The path is kept only if it still starts
  // next to the new clue cell, otherwise it is cleared so the author redraws it.
  const canDrop = (pi, r, c) => {
    const p = draft.placements[pi]
    if (!p || draft.cells[r][c].role === 'block' || pathKeys.has(cellKey(r, c))) return false
    // A picture's clue moves only with its picture.
    if (pictureKeys.has(cellKey(r, c)) || pictureKeys.has(cellKey(p.clueCellPos.r, p.clueCellPos.c))) return false
    if (samePos(p.clueCellPos, { r, c })) return false
    return cluesAt(r, c).length < MAX_CLUES_PER_CELL
  }
  function moveClue(pi, r, c) {
    if (readOnly || mode !== 'clues' || !canDrop(pi, r, c)) return
    patch(pi, (p) => ({
      ...p,
      clueCellPos: { r, c },
      path: p.path.length > 0 && isAdjacent({ r, c }, p.path[0]) ? p.path : [],
    }))
    setSel(pi)
  }

  // A picture moves with its clue. As for a text clue, a path that no longer starts beside it is cleared.
  const canMovePicture = (i, anchor) => pictureFits(draft, anchor, i)
  function movePicture(i, anchor) {
    if (readOnly || !canMovePicture(i, anchor)) return
    const { clueCellPos, pictureAt: from, path } = draft.placements[i]
    const to = { r: clueCellPos.r + anchor.r - from.r, c: clueCellPos.c + anchor.c - from.c }
    const under = (q) => imageCells(anchor).some((cell) => samePos(cell, q))
    const keeps = path.length > 0 && isAdjacent(to, path[0]) && !path.some(under)
    patch(i, (p) => ({ ...p, clueCellPos: to, pictureAt: anchor, path: keeps ? path : [] }))
    setSel(i)
  }

  // Back to a text definition: the answer and the path stay.
  function removePicture(i) {
    clearErrorAt(i)
    upload.setMessage(null)
    patch(i, ({ pictureAt: _, ...p }) => {
      const { image: __, ...snapshot } = p.snapshot
      return { ...unlink(p), snapshot: { ...snapshot, clue: '' } }
    })
  }

  function addSecondClue(pos) {
    if (readOnly || pictureKeys.has(cellKey(pos.r, pos.c)) || cluesAt(pos.r, pos.c).length >= MAX_CLUES_PER_CELL) return
    emit({
      ...draft,
      placements: [
        ...draft.placements,
        { clueCellPos: { r: pos.r, c: pos.c }, path: [], snapshot: { clue: '', answer: '' } },
      ],
    })
    setSel(draft.placements.length)
    focusClueInput.current = true
  }

  // Taking a pick back restores the text and the link, never the path.
  function takeBackPick({ index, before }) {
    // The cells the picture gave up may be taken by now.
    const at = before.pictureAt
    const covered = (q) => imageCells(at).some((cell) => samePos(cell, q))
    if (at && (!pictureFits(draft, at, index) || draft.placements[index].path.some(covered))) {
      forgetUndo()
      return upload.noRoom()
    }
    patch(index, ({ pictureAt: _, clueId: __, replacesId: ___, ...p }) => ({ ...p, ...before }))
    forgetUndo()
    setMode('clues')
    setSel(index)
    focusClueInput.current = true
  }

  // A deleted clue comes back whole: path, picture, link and text not yet saved. Not `select`, which would open the
  // picker's sheet for an empty slot, and focus goes to its cell: a picture clue has no text field.
  function restoreDeleted({ index, placement }) {
    const { placements } = draft
    emit({ ...draft, placements: [...placements.slice(0, index), placement, ...placements.slice(index)] })
    forgetUndo()
    setMode('clues')
    setSel(index)
    focusCell(placement.clueCellPos)
    // Links a clue whose bank save finished while it was gone.
    commit(index)
  }

  const takeBack = () => {
    const { offered } = undo
    if (offered.kind === 'pick') takeBackPick(offered)
    else restoreDeleted(offered)
  }

  // After adding a clue, taking a pick back or F2, move focus to its first field (a picture clue has only the answer)
  // so the author can type at once.
  const clueInput = useRef(null)
  const focusClueInput = useRef(false)
  useEffect(() => {
    if (focusClueInput.current && clueInput.current) {
      focusClueInput.current = false
      clueInput.current.focus()
    }
  }, [sel, draft])

  // Deleting removes the button that had focus: move it to the one that brings the clue back.
  const undoButton = useRef(null)
  const focusUndo = useRef(false)
  useEffect(() => {
    if (focusUndo.current && undoButton.current) {
      focusUndo.current = false
      undoButton.current.focus()
    }
  }, [draft])

  function resize(nextRows, nextCols) {
    const rr = Math.min(MAX_SIZE, Math.max(1, nextRows || 1))
    const cc = Math.min(MAX_SIZE, Math.max(1, nextCols || 1))
    const inside = (p) => p.r < rr && p.c < cc
    const placements = draft.placements.filter(
      (p) => inside(p.clueCellPos) && p.path.every(inside) && (!p.pictureAt || imageCells(p.pictureAt).every(inside))
    )
    const dropped = draft.placements.length - placements.length
    // Autosave follows and restoring the size does not bring the clues back, so ask first.
    if (dropped > 0 && !window.confirm(a.confirmShrink(dropped))) return false
    emit({
      ...draft,
      rows: rr,
      cols: cc,
      cells: blankCells(rr, cc, draft.cells),
      placements,
    })
    setSel(null)
    forgetUndo() // placement indexes may have shifted
  }

  function removeSelected() {
    undo.rememberDelete(sel)
    focusUndo.current = true
    // The Undo button is fixed to the screen, so focusing it does not bring the grid back into view.
    cellAt(selected.clueCellPos).scrollIntoView({ block: 'nearest', behavior: 'instant' })
    emit({ ...draft, placements: draft.placements.filter((_, i) => i !== sel) })
    setSel(null)
  }

  // The clue form holds focus when "Done" closes it: hand focus back to the clue's cell.
  const root = useRef(null)
  const cellAt = ({ r, c }) => root.current.querySelector(`[data-cell="${r}-${c}"]`)
  const focusCell = (pos) => cellAt(pos).focus()
  const focusSelectedCell = () => focusCell(selected.clueCellPos)

  function dismissUndo() {
    const { offered } = undo
    // After a delete, the clue at that index is another one, or none.
    focusCell((offered.kind === 'delete' ? offered.placement : draft.placements[offered.index]).clueCellPos)
    forgetUndo()
  }

  const modeButton = (value, label) => (
    <button
      type="button"
      disabled={readOnly}
      aria-pressed={mode === value}
      onClick={() => setMode(value)}
      className={cx(BTN_GHOST, 'au-toggle')}
    >
      {label}
    </button>
  )

  const clueHint = selected ? a.hintSelected : a.hintIdle
  const hint = { cells: a.hintCells, clues: clueHint }[mode]

  return (
    <div className="au-editor" ref={root}>
      <div className="au-editor__head">
        <DocumentTitle name={[a.heading, draft.title?.trim()].filter(Boolean).join(': ')} />
        <h1 className="au-editor__title">{a.heading}</h1>
        {notice}
      </div>

      <div className="au-editor__main">
        <div className="au-bar" role="group" aria-label={a.modes}>
          {modeButton('cells', a.cellsMode)}
          {modeButton('clues', a.cluesMode)}
        </div>
        {/* Every hint takes the same place, so the tallest holds it and the grid stays still. */}
        <div className="au-modehint">
          {[a.hintCells, a.hintIdle, a.hintSelected].map((text) => (
            <p key={text} className={cx('au-hint', text !== hint && 'au-hint--off')}>
              {text}
            </p>
          ))}
        </div>
        <p className="au-hint au-hint--warn" role="status">
          {showNotice && <Msg m={{ key: 'pathTurn' }} />}
        </p>
        <EditorGrid
          draft={draft}
          rows={rows}
          cols={cols}
          readOnly={readOnly}
          mode={mode}
          sel={sel}
          analysis={analysis}
          renderBoard={renderBoard}
          selPathOrder={selPathOrder}
          nextKeys={nextKeys}
          counts={counts}
          missingPictures={missingPictures}
          cluesAt={cluesAt}
          canDrop={canDrop}
          onCellClick={clickCell}
          onSelect={select}
          onMoveClue={moveClue}
          canMovePicture={canMovePicture}
          onMovePicture={movePicture}
          onAddSecondClue={addSecondClue}
          onEditClue={editClue}
        />
      </div>

      <div className="au-editor__side">
        {!fixedId && (
          <div className="au-bar au-bar--end">
            <label className="au-field">
              {a.id}
              <input
                value={draft.id}
                dir="ltr"
                disabled={readOnly}
                onChange={(e) => emit({ ...draft, id: e.target.value.trim() })}
                className="au-input au-input--short"
              />
            </label>
          </div>
        )}
        {textFields ?? (
          <BoardTextFields
            title={draft.title}
            description={draft.description ?? ''}
            disabled={readOnly}
            onChange={(change) => emit({ ...draft, ...change })}
          />
        )}
        <div className="au-bar au-bar--end">
          <SizeInput label={a.rows} value={rows} disabled={readOnly} onCommit={(n) => resize(n, cols)} />
          <SizeInput label={a.cols} value={cols} disabled={readOnly} onCommit={(n) => resize(rows, n)} />
        </div>

        {selected && mode === 'clues' && (
          <ClueForm
            key={sel}
            selected={selected}
            index={sel}
            sharedCell={sharedCell}
            uploading={uploading}
            pictureMissing={missingPictures.has(selected.snapshot.image)}
            onChoosePicture={onUploadImage && (() => upload.choose(sel))}
            onRemovePicture={() => removePicture(sel)}
            canMovePicture={(anchor) => canMovePicture(sel, anchor)}
            onMovePicture={(anchor) => movePicture(sel, anchor)}
            readOnly={readOnly}
            inputRef={clueInput}
            bank={bank}
            lastUsed={lastUsed}
            pattern={pattern}
            usedHere={usedHere}
            phone={phone}
            sheetOpen={sheetOpen}
            onSheetOpen={() => setSheetOpen(true)}
            onSheetClose={() => setSheetOpen(false)}
            onCommitClue={onCommitClue}
            ready={readyToSave(draft.placements, sel)}
            committing={committing.includes(selKey)}
            commitError={commitErrors[selKey]}
            onEdit={(field, text) => editSnapshot(sel, field, text)}
            onCommit={() => commit(sel)}
            onPick={(entry) => pick(sel, entry)}
            onClearPath={() => patch(sel, (p) => ({ ...p, path: [] }))}
            onDelete={removeSelected}
            onAddSecond={() => addSecondClue(selected.clueCellPos)}
            onBackToGrid={focusSelectedCell}
            onDone={() => {
              // Retries a save that failed: the fields may not hold focus to leave.
              commit(sel)
              focusSelectedCell()
              setSel(null)
            }}
          />
        )}

        {onUploadImage && !readOnly && <PictureUpload upload={upload} />}

        <ValidationList
          errors={errors}
          warnings={warnings}
          placements={board.placements}
          onSelect={(i) => {
            setMode('clues')
            select(i)
          }}
        />

        {children}
      </div>

      <UndoToast
        kind={readOnly ? undefined : undo.offered?.kind}
        undoRef={undoButton}
        onUndo={takeBack}
        onDismiss={dismissUndo}
      />
    </div>
  )
}
