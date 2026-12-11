// The board editing UI: grid, mode toggle, size/id/title/description fields, clue form and
// the live validation list. Controlled: `value` is the draft object and
// `onChange(nextDraft)` replaces it. It knows nothing about storage, routing or
// files; the page around it owns those. `children` render under the validation
// list (the page puts its action buttons there) and `notice` renders above the grid
// (the page's save state and way back). `readOnly` still draws the grid and the
// validation list but disables every editing control and click handler. `textFields`
// replaces the title and description fields (a published board's owner can still edit those).
// `fixedId` makes the board id field read-only, for a page whose board already has its id.
// Optional clue bank props (the server-backed draft page passes them, /author/local does not):
// `bank` (rows { id, clue, answer, archived_at }) enables the picker, `onCommitClue({ clue, answer })`
// (async, resolves { data: row } or { error }) saves a typed pair to the bank, and `requireClueId`
// makes an uncommitted placement a validation error. `lastUsed` (clue id -> timestamp) ranks the picker.
// Without them it edits plain snapshots. `onUploadImage(file)` (async, resolves { data: src } or { error })
// enables picture mode, and `onUploading(busy)` reports an upload in progress.

import { useEffect, useMemo, useRef, useState } from 'react'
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
} from '../../boardRender'
import { validateBoard } from '../../validateBoard'
import { toBoardRow } from '../../boardSql'
import { checkClueInput, isEmptySlot, PICTURE_CLUE, slotCounts } from '../../clueBankRules'
import { blankCells } from './boardCells'
import BoardTextFields from './BoardTextFields'
import { useAuthorCopy } from './authorCopy'
import { toMessage } from './messages'
import { BTN_GHOST } from './ui'
import { cx } from '../../cx'
import ClueForm from './ClueForm'
import EditorGrid from './EditorGrid'
import PicturePanel from './PicturePanel'
import { usePictures } from './usePictures'
import SizeInput from './SizeInput'
import UndoToast from './UndoToast'
import { useUndoPick } from './useUndoPick'
import { useMediaQuery } from './useMediaQuery'
import ValidationList from './ValidationList'

const samePos = (a, b) => a.r === b.r && a.c === b.c

// Names a bank save by its text: a clue's place in the list shifts on delete, resize and undo.
const pairKey = (snapshot) => {
  const ok = checkClueInput(snapshot)
  return ok.error ? null : `${ok.clue}\u0000${ok.answer}`
}

export default function BoardEditor({
  value: draft,
  onChange,
  readOnly = false,
  fixedId = false,
  bank,
  lastUsed,
  onCommitClue,
  onUploadImage,
  onUploading,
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

  // The selection indexes into this draft's placements, so drop it when the draft
  // is replaced from outside (import, new board) rather than by our own edits.
  const lastEmitted = useRef(draft)
  const undoPick = useUndoPick(draft.placements)
  const forgetPick = undoPick.forget
  useEffect(() => {
    if (draft !== lastEmitted.current) {
      setSel(null)
      forgetPick()
    }
    lastEmitted.current = draft
  }, [draft, forgetPick])
  const emit = (next) => {
    lastEmitted.current = next
    onChange(next)
  }

  // Typing in the clue form unlinks the placement (it becomes pending); pressing Enter, or focus leaving the
  // fields and picker, with both fields valid commits the pair to the bank and links it. The old
  // bank entry is never touched. The commit applies to the unlinked placements that still hold that text.
  // Only the forms of clues with that text show its state.
  const [commitError, setCommitError] = useState(null) // { key, error }
  const [committing, setCommitting] = useState([]) // pair keys with a commit in flight
  const inFlight = useRef(new Set())
  const unlink = ({ clueId, ...rest }) => rest
  const editSnapshot = (i, field, text) => {
    setCommitError(null)
    // Otherwise committing the same pair again would bring the offer back.
    if (undoPick.offered?.index === i) forgetPick()
    patch(i, (p) => {
      // A picture's clue has its fixed text, which an older local copy may lack.
      const fixed = pictureAt(draft.images, p.clueCellPos.r, p.clueCellPos.c) && { clue: PICTURE_CLUE }
      return { ...unlink(p), snapshot: { ...p.snapshot, [field]: text, ...fixed } }
    })
  }
  const pick = (i, entry) => {
    setCommitError(null)
    undoPick.remember(i, entry)
    patch(i, (p) => ({ ...p, snapshot: { clue: entry.clue, answer: entry.answer }, clueId: entry.id }))
  }
  async function commit(i) {
    // Not `draft`: closing the picker's sheet can commit right after a pick, before the next render.
    const p = lastEmitted.current.placements[i]
    if (readOnly || !onCommitClue || !p || p.clueId != null) return
    const key = pairKey(p.snapshot)
    if (!key || inFlight.current.has(key)) return
    inFlight.current.add(key)
    setCommitting([...inFlight.current])
    setCommitError(null)
    const { clue, answer } = checkClueInput(p.snapshot)
    const { data, error } = await onCommitClue({ clue, answer })
    inFlight.current.delete(key)
    setCommitting([...inFlight.current])
    if (error) {
      setCommitError({ key, error: toMessage(error) })
      return
    }
    const latest = lastEmitted.current
    const waiting = (q) => q.clueId == null && pairKey(q.snapshot) === key
    if (!latest.placements.some(waiting)) return
    emit({
      ...latest,
      placements: latest.placements.map((q) =>
        waiting(q) ? { ...q, snapshot: { clue: data.clue, answer: data.answer }, clueId: data.id } : q
      ),
    })
  }

  // A new picture's clue is selected, ready for its path and answer, unless another was picked during the upload.
  const onAdded = (i) => {
    setMode('clues')
    setSel((current) => current ?? i)
    forgetPick()
  }
  const pictures = usePictures({ draft, latest: lastEmitted, emit, onUploadImage, onAdded })
  const { uploading } = pictures
  useEffect(() => onUploading?.(uploading), [uploading, onUploading])

  const { rows, cols } = draft
  const board = useMemo(() => toBoardRow(draft), [draft])
  const { errors, warnings } = useMemo(() => validateBoard(board, { requireClueId }), [board, requireClueId])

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
    () => new Set((draft.images ?? []).flatMap((image) => imageCells(image).map((q) => cellKey(q.r, q.c)))),
    [draft.images]
  )
  // Picture answers are not offered to text clues.
  const textBank = useMemo(() => bank?.filter((entry) => entry.clue !== PICTURE_CLUE), [bank])
  const counts = useMemo(
    () => (textBank && !readOnly ? slotCounts(textBank, draft.placements) : undefined),
    [textBank, readOnly, draft.placements]
  )
  const selected = sel != null ? draft.placements[sel] : null
  const selKey = selected && pairKey(selected.snapshot)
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
  // The clue of a picture: it has one.
  // (A draft from before ADR 0026 can have more; they are stepped through and the extras deleted.)
  const pictureClues = (image) => imageCells(image).flatMap((q) => cluesAt(q.r, q.c))
  const selectedPicture = selected && pictureAt(draft.images, selected.clueCellPos.r, selected.clueCellPos.c)
  const sharedCell = selected ? cluesAt(selected.clueCellPos.r, selected.clueCellPos.c) : []
  const patch = (i, fn) => emit({ ...draft, placements: draft.placements.map((p, j) => (j === i ? fn(p) : p)) })

  const select = (i) => {
    setSel(i)
    if (phone && isEmptySlot(draft.placements[i])) setSheetOpen(true)
  }

  // A clue appended to the draft, and selected.
  const addClue = (clueCellPos, text = '') => {
    emit({
      ...draft,
      placements: [...draft.placements, { clueCellPos, path: [], snapshot: { clue: text, answer: '' } }],
    })
    setSel(draft.placements.length)
  }

  // Selects the picture's clue, making it again if it was lost.
  const selectPicture = (image, r, c) => {
    setMode('clues')
    const here = pictureClues(image)
    if (here.length === 0) addClue({ r, c }, PICTURE_CLUE)
    else select(here[(here.indexOf(sel) + 1) % here.length])
  }

  function clickCell(r, c) {
    if (readOnly) return
    const image = pictureAt(draft.images, r, c)
    if (mode === 'pictures') {
      if (image) return selectPicture(image, r, c)
      setSel(null)
      return pictures.add(r, c)
    }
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

    if (image) return selectPicture(image, r, c)

    const here = cluesAt(r, c)
    if (selected) {
      const free = here.length === 0 && !pictureKeys.has(cellKey(r, c))
      // A picture's path may start beside any of its cells.
      if (selectedPicture && selected.path.length === 0 && free) {
        const start = imageCells(selectedPicture).find((q) => isAdjacent(q, { r, c }))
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
        patch(sel, (p) => ({ ...p, path: [...p.path, { r, c }] }))
        return
      }
    }
    if (here.length > 0) {
      select(here.length > 1 && here[0] === sel ? here[1] : here[0])
      return
    }
    if (!pathKeys.has(cellKey(r, c))) addClue({ r, c })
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
  function takeBack() {
    const { index, before } = undoPick.offered
    patch(index, (p) => ({ ...unlink(p), ...before }))
    forgetPick()
    setMode('clues')
    setSel(index)
    focusClueInput.current = true
  }

  // After adding a clue or taking a pick back, move focus to its text field so the author can type at once.
  const clueInput = useRef(null)
  const focusClueInput = useRef(false)
  useEffect(() => {
    if (focusClueInput.current && clueInput.current) {
      focusClueInput.current = false
      clueInput.current.focus()
    }
  }, [sel, draft])

  function resize(nextRows, nextCols) {
    const rr = Math.min(MAX_SIZE, Math.max(1, nextRows || 1))
    const cc = Math.min(MAX_SIZE, Math.max(1, nextCols || 1))
    const inside = (p) => p.r < rr && p.c < cc
    const images = draft.images?.filter((image) => imageCells(image).every(inside))
    // A picture's clue goes with it.
    const lost = (draft.images ?? []).filter((image) => !images.includes(image)).flatMap(imageCells)
    const placements = draft.placements.filter(
      (p) => inside(p.clueCellPos) && p.path.every(inside) && !lost.some((q) => samePos(q, p.clueCellPos))
    )
    const dropped = draft.placements.length - placements.length
    const droppedImages = (draft.images?.length ?? 0) - (images?.length ?? 0)
    // Autosave follows and restoring the size does not bring the clues or pictures back, so ask first.
    if (droppedImages > 0) {
      if (!window.confirm(a.confirmShrinkPictures(dropped, droppedImages))) return false
    } else if (dropped > 0 && !window.confirm(a.confirmShrink(dropped))) return false
    emit({
      ...draft,
      rows: rr,
      cols: cc,
      cells: blankCells(rr, cc, draft.cells),
      placements,
      ...(images && { images }),
    })
    setSel(null)
    forgetPick() // placement indexes may have shifted
  }

  function removeSelected() {
    emit({ ...draft, placements: draft.placements.filter((_, i) => i !== sel) })
    setSel(null)
    forgetPick()
  }

  // The clue form holds focus when "Done" or "Delete clue" closes it: hand focus back to the clue's cell.
  const root = useRef(null)
  const focusCell = ({ r, c }) => root.current.querySelector(`[data-cell="${r}-${c}"]`).focus()
  const focusSelectedCell = () => focusCell(selected.clueCellPos)

  function dismissUndo() {
    focusCell(draft.placements[undoPick.offered.index].clueCellPos)
    forgetPick()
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
  const hint = { cells: a.hintCells, clues: clueHint, pictures: a.hintPictures }[mode]

  return (
    <div className="au-editor" ref={root}>
      <div className="au-editor__head">
        <h1 className="au-editor__title">{a.heading}</h1>
        {notice}
      </div>

      <div className="au-editor__main">
        <div className="au-bar" role="group" aria-label={a.modes}>
          {modeButton('cells', a.cellsMode)}
          {modeButton('clues', a.cluesMode)}
          {onUploadImage && modeButton('pictures', a.picturesMode)}
        </div>
        <p className="au-hint">{hint}</p>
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
          counts={counts}
          cluesAt={cluesAt}
          canDrop={canDrop}
          onCellClick={clickCell}
          onSelect={select}
          onMoveClue={moveClue}
          canMovePicture={pictures.canMove}
          onMovePicture={pictures.move}
          onAddSecondClue={addSecondClue}
        />
      </div>

      <div className="au-editor__side">
        <div className="au-bar au-bar--end">
          <label className="au-field">
            {a.id}
            <input
              value={draft.id}
              dir="ltr"
              disabled={readOnly}
              readOnly={fixedId}
              onChange={(e) => emit({ ...draft, id: e.target.value.trim() })}
              className="au-input au-input--short"
            />
          </label>
        </div>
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
            onPicture={Boolean(selectedPicture)}
            extra={Boolean(selectedPicture) && pictureClues(selectedPicture).length > 1}
            readOnly={readOnly}
            inputRef={clueInput}
            bank={textBank}
            lastUsed={lastUsed}
            pattern={pattern}
            usedHere={usedHere}
            phone={phone}
            sheetOpen={sheetOpen}
            onSheetOpen={() => setSheetOpen(true)}
            onSheetClose={() => setSheetOpen(false)}
            onCommitClue={onCommitClue}
            committing={committing.includes(selKey)}
            commitError={selKey && commitError?.key === selKey ? commitError.error : null}
            onEdit={(field, text) => editSnapshot(sel, field, text)}
            onCommit={() => commit(sel)}
            onPick={(entry) => pick(sel, entry)}
            onClearPath={() => patch(sel, (p) => ({ ...p, path: [] }))}
            onDelete={() => {
              focusSelectedCell()
              removeSelected()
            }}
            onAddSecond={() => addSecondClue(selected.clueCellPos)}
            onDone={() => {
              focusSelectedCell()
              setSel(null)
            }}
          />
        )}

        {onUploadImage && !readOnly && (
          <PicturePanel
            pictures={pictures}
            image={mode === 'clues' ? selectedPicture : undefined}
            onRemove={() => {
              focusCell(selected.clueCellPos)
              pictures.remove(selectedPicture)
              setSel(null)
              forgetPick()
            }}
          />
        )}

        <ValidationList errors={errors} warnings={warnings} />

        {children}
      </div>

      <UndoToast open={Boolean(undoPick.offered)} onUndo={takeBack} onDismiss={dismissUndo} />
    </div>
  )
}
