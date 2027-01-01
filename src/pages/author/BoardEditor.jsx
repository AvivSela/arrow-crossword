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

import { useMemo } from 'react'
import { toBoardRow } from '../../boardSql'
import { readyToSave } from '../../clueBankRules'
import { useAuthorCopy } from './authorCopy'
import { entryKey } from './clueCommit'
import { useClueCommit } from './useClueCommit'
import BoardFields from './BoardFields'
import ClueForm from './ClueForm'
import EditorGrid from './EditorGrid'
import EditorOverlays from './EditorOverlays'
import EditorToolbar, { HowToDraw } from './EditorToolbar'
import PictureUpload from './PictureUpload'
import { usePictureUpload } from './usePictureUpload'
import UploadStatus from './UploadStatus'
import { useBoardChecks } from './useBoardChecks'
import { useEditorActions } from './useEditorActions'
import { useEditorFocus } from './useEditorFocus'
import { useEditorSelection } from './useEditorSelection'
import { useExtendPath } from './useExtendPath'
import { useUploadReports } from './useUploadReports'
import ValidationList from './ValidationList'
import { DocumentTitle } from '../../useDocumentTitle'

const NONE_MISSING = new Set()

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
  const selection = useEditorSelection(draft, onChange)
  const { mode, setMode, sel, setSel, selected, formOpen, phone, sheetOpen, setSheetOpen, lastEmitted, emit, undo } =
    selection

  // After the selection's effect: this one's sweep reads the draft that one has just taken in.
  const board = useMemo(() => toBoardRow(draft), [draft])
  const { commit, clearErrorAt, commitErrors, committing, pending } = useClueCommit({
    draft,
    board,
    sel,
    mode,
    readOnly,
    lastEmitted,
    emit,
    onCommitClue,
    onDropClue,
    onPending,
  })

  // The answer may be typed already, and no field loses focus to save it.
  const upload = usePictureUpload({ boardId: draft.id, latest: lastEmitted, emit, onUploadImage, onPlaced: commit })
  const { uploading, message } = upload
  useUploadReports(upload, sel, onUploading)

  const selKey = selected && entryKey(selected.snapshot)
  const extend = useExtendPath(selected, sel)
  const { refs, ...focus } = useEditorFocus({ draft, sel, selected, uploading, message })
  const { root, side, clueInput, otherClueButton, undoButton } = refs
  const checks = useBoardChecks({
    draft,
    board,
    sel,
    selected,
    closed: extend.closed,
    pending,
    requireClueId,
    missingPictures,
    bank,
    readOnly,
  })
  const actions = useEditorActions({
    draft,
    mode,
    sel,
    selected,
    sharedCell: checks.sharedCell,
    closed: extend.closed,
    readOnly,
    phone,
    lastEmitted,
    emit,
    undo,
    upload,
    extend,
    focus,
    commit,
    clearErrorAt,
    onDropClue,
    setMode,
    setSel,
    setSheetOpen,
  })

  const uploadStatus = onUploadImage && !readOnly && <UploadStatus upload={upload} />

  return (
    <div className="au-editor" ref={root}>
      <div className="au-editor__head">
        <DocumentTitle name={[a.heading, draft.title?.trim()].filter(Boolean).join(': ')} />
        <h1 className="au-editor__title">{a.heading}</h1>
        {notice}
      </div>

      <div className="au-editor__main">
        <EditorToolbar
          mode={mode}
          onMode={setMode}
          zoom={focus.zoom}
          setZoom={focus.setZoom}
          readOnly={readOnly}
          hasSelection={Boolean(selected)}
        />
        <EditorGrid
          draft={draft}
          rows={draft.rows}
          cols={draft.cols}
          readOnly={readOnly}
          mode={mode}
          sel={sel}
          analysis={checks.analysis}
          renderBoard={checks.renderBoard}
          selPathOrder={checks.selPathOrder}
          nextKeys={checks.nextKeys}
          counts={checks.counts}
          missingPictures={missingPictures}
          cluesAt={actions.cluesAt}
          onCellClick={actions.clickCell}
          canPaint={actions.canPaint}
          onPaint={actions.paintCells}
          onSelect={actions.pickInGrid}
          onMoveClue={(i, r, c) => actions.move(i, { r, c })}
          onMovePicture={actions.movePicture}
          onAddSecondClue={actions.addSecondClue}
          flash={focus.flash}
          clashes={checks.clashes}
          onEditClue={actions.editClue}
          zoom={focus.zoom}
        />
        <HowToDraw />
      </div>

      <div className="au-editor__side" ref={side}>
        {/* First, right under the grid: on a phone the board fields would push it a screen away. */}
        {formOpen && (
          <ClueForm
            key={sel}
            selected={selected}
            index={sel}
            sharedCell={checks.sharedCell}
            uploading={uploading}
            uploadStatus={uploadStatus}
            pictureMissing={missingPictures.has(selected.snapshot.image)}
            onChoosePicture={onUploadImage && (() => upload.choose(sel))}
            onRemovePicture={actions.removePicture}
            canMovePicture={(anchor) => actions.canMovePicture(sel, anchor)}
            onMovePicture={(anchor) => actions.movePicture(sel, anchor)}
            readOnly={readOnly}
            inputRef={clueInput}
            onFieldFocus={focus.revealPath}
            bank={bank}
            lastUsed={lastUsed}
            pattern={checks.pattern}
            clashes={checks.clashes}
            placements={board.placements}
            usedHere={checks.usedHere}
            phone={phone}
            sheetOpen={sheetOpen}
            onSheetOpen={() => setSheetOpen(true)}
            onSheetClose={() => setSheetOpen(false)}
            onCommitClue={onCommitClue}
            ready={readyToSave(draft.placements, sel)}
            committing={committing.includes(selKey)}
            commitError={commitErrors[selKey]}
            onEdit={actions.editSnapshot}
            onCommit={() => commit(sel)}
            onPick={actions.pick}
            onClearPath={actions.clearPath}
            finished={extend.finished}
            extending={extend.extending}
            onToggleExtend={extend.toggle}
            onDelete={actions.remove}
            onAddSecond={() => actions.addSecondClue(selected.clueCellPos)}
            otherClueRef={otherClueButton}
            onOtherClue={actions.otherClue}
            onBackToGrid={actions.focusSelectedCell}
            onDone={actions.done}
          />
        )}

        <BoardFields
          draft={draft}
          readOnly={readOnly}
          fixedId={fixedId}
          textFields={textFields}
          onChange={(change) => emit({ ...draft, ...change })}
          onResize={actions.resize}
        />

        {onUploadImage && !readOnly && <PictureUpload upload={upload} />}
        {!formOpen && uploadStatus}

        <ValidationList
          errors={checks.errors}
          warnings={checks.warnings}
          placements={board.placements}
          onSelect={actions.showClue}
        />

        {children}
      </div>

      <EditorOverlays
        selection={selection}
        fieldRef={clueInput}
        undoRef={undoButton}
        actions={actions}
        readOnly={readOnly}
      />
    </div>
  )
}
