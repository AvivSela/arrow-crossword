// @ts-check
// The selected placement's form: its definition (text or picture) and answer, bank status, picker and path actions.
// The editor owns the draft, the selection and the bank-commit state. It keys this form by selection, which resets the
// picker's combobox state, the only state kept here.
// On phones the picker moves into a sheet and the two fields are plain inputs.

import { useId, useRef } from 'react'
import { checkAnswer } from '../../clueBankRules'
import AnswerNotes from './AnswerNotes'
import { useAuthorCopy } from './authorCopy'
import BankSection from './BankSection'
import ClueActions from './ClueActions'
import ClueField from './ClueField'
import { answerDescribedBy, bankStatus, clashTexts, isLinked } from './clueFormState'
import DefinitionFields from './DefinitionFields'
import { useBankCombobox } from './useBankCombobox'
import { useLeaveArea } from './useLeaveArea'

/** @import { BankEntry, Placement, Pos } from '../../types.js' */
/** @import { CommitClue } from './useClueCommit.js' */
/** @import { UploadMessage } from './usePictureUpload.js' */

/**
 * @typedef {{
 *   selected: Placement,
 *   index: number,
 *   sharedCell: number[],
 *   uploading: boolean,
 *   uploadStatus: import('react').ReactNode,
 *   pictureProblem: import('./requireClue').PictureProblem | null,
 *   onChoosePicture?: () => void,
 *   onRemovePicture: () => void,
 *   canMovePicture: (anchor: Pos) => boolean,
 *   onMovePicture: (anchor: Pos) => void,
 *   readOnly: boolean,
 *   inputRef: import('react').RefObject<HTMLInputElement | null>,
 *   onFieldFocus: (input: HTMLInputElement) => void,
 *   bank?: BankEntry[],
 *   pattern: (string | null)[],
 *   usedHere: Set<string>,
 *   clashes: { sides: import('./crossings.js').Side[] }[],
 *   placements: Placement[],
 *   lastUsed?: Map<string, string>,
 *   onCommitClue?: CommitClue,
 *   ready: boolean,
 *   committing: boolean,
 *   commitError?: UploadMessage,
 *   onEdit: (field: 'clue' | 'answer', text: string) => void,
 *   onCommit: () => void,
 *   onPick: (entry: BankEntry) => void,
 *   onClearPath: () => void,
 *   finished: boolean,
 *   extending: boolean,
 *   onToggleExtend: () => void,
 *   onDelete: () => void,
 *   onAddSecond: () => void,
 *   onOtherClue: () => void,
 *   otherClueRef: import('react').RefObject<HTMLButtonElement | null>,
 *   onDone: () => void,
 *   onBackToGrid: () => void,
 *   phone: boolean,
 *   sheetOpen: boolean,
 *   onSheetOpen: () => void,
 *   onSheetClose: () => void,
 * }} ClueFormProps
 */

/** @type {BankEntry[]} */
const EMPTY_BANK = []

/** @param {ClueFormProps} props */
export default function ClueForm({
  selected,
  index,
  sharedCell,
  uploading,
  uploadStatus,
  pictureProblem,
  onChoosePicture,
  onRemovePicture,
  canMovePicture,
  onMovePicture,
  readOnly,
  inputRef,
  onFieldFocus,
  bank,
  pattern,
  usedHere,
  clashes,
  placements,
  lastUsed,
  onCommitClue,
  ready,
  committing,
  commitError,
  onEdit,
  onCommit,
  onPick,
  onClearPath,
  finished,
  extending,
  onToggleExtend,
  onDelete,
  onAddSecond,
  onOtherClue,
  otherClueRef,
  onDone,
  onBackToGrid,
  phone,
  sheetOpen,
  onSheetOpen,
  onSheetClose,
}) {
  const { form: a, issues } = useAuthorCopy()
  const problems = clashTexts(issues, placements, clashes, index)
  const problemsId = useId()
  const onPicture = Boolean(selected.pictureAt)
  // Said at the field, with or without a path: publish validation skips a clue that has none.
  const notHebrew = checkAnswer(selected.snapshot.answer).reason === 'answerNotHebrew'
  const linked = isLinked(selected, pictureProblem)
  const length = selected.path.length
  const dialog = useRef(/** @type {HTMLDialogElement | null} */ (null))
  const combobox = useBankCombobox({
    bank: bank ?? EMPTY_BANK,
    length,
    pattern,
    usedHere,
    lastUsed,
    inSheet: phone,
    onPick: (entry) => {
      onPick(entry)
      dialog.current?.close()
    },
  })
  const { area, deleteButton, onMouseDown, onFocus, onBlur } = useLeaveArea({ onCommit, onFieldFocus })
  const hintId = useId()
  const errorId = useId()
  const keys = readOnly ? {} : { 'aria-describedby': hintId, 'aria-keyshortcuts': 'F2' }
  // F2 goes back to the clue's cell, and so does an Escape that nothing else used (an open suggestion list takes the
  // first one). In the picker, its sheet or its search box, Escape means something else.
  // The target is any element the key bubbled up from: one that is not an input has no `type`, so not "search".
  /** @param {import('react').KeyboardEvent<HTMLFieldSetElement> & { target: HTMLInputElement }} e */
  const backToGrid = (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing || dialog.current?.contains(e.target)) return
    const escape = e.key === 'Escape' && !e.defaultPrevented && e.target.type !== 'search'
    if (e.key !== 'F2' && !escape) return
    e.preventDefault()
    onBackToGrid()
  }
  const picking = Boolean(bank && onCommitClue && !readOnly)
  const suggesting = picking && !phone
  const describedBy = answerDescribedBy(problems.length > 0 && problemsId, notHebrew && errorId, keys)
  const textField = { keys, combobox, suggesting, onEdit, onCommit }
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- keys bubbling up from its fields
    <fieldset disabled={readOnly} className="au-fieldset" onKeyDown={backToGrid}>
      <legend>
        {a.legend(index + 1)}
        {sharedCell.length > 1 && ` · ${a.inCell(sharedCell.indexOf(index) + 1, sharedCell.length)}`}
      </legend>
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- it only keeps focus where it is */}
      <div ref={area} className="au-contents" onMouseDown={onMouseDown} onFocus={onFocus} onBlur={onBlur}>
        <DefinitionFields
          selected={selected}
          inputRef={inputRef}
          uploading={uploading}
          uploadStatus={uploadStatus}
          pictureProblem={pictureProblem}
          onChoosePicture={onChoosePicture}
          onRemovePicture={onRemovePicture}
          canMovePicture={canMovePicture}
          onMovePicture={onMovePicture}
          textField={textField}
        />
        <ClueField
          {...textField}
          field="answer"
          value={selected.snapshot.answer}
          inputRef={onPicture ? inputRef : undefined}
          invalid={notHebrew}
          describedBy={describedBy}
        />
        <AnswerNotes
          problems={problems}
          problemsId={problemsId}
          notHebrew={notHebrew}
          errorId={errorId}
          answer={selected.snapshot.answer}
          length={length}
          readOnly={readOnly}
          hintId={hintId}
        />
        {bank && onCommitClue && (
          <BankSection
            status={bankStatus({ problem: pictureProblem, linked, committing, commitError, readOnly, ready })}
            linked={linked}
            commitError={commitError}
            picking={picking}
            phone={phone}
            sheetOpen={sheetOpen}
            onSheetOpen={onSheetOpen}
            onSheetClose={onSheetClose}
            combobox={combobox}
            length={length}
            pattern={pattern}
            dialogRef={dialog}
            inputRef={inputRef}
          />
        )}
      </div>
      <ClueActions
        onClearPath={onClearPath}
        finished={finished}
        extending={extending}
        onToggleExtend={onToggleExtend}
        deleteButton={deleteButton}
        onDelete={onDelete}
        onPicture={onPicture}
        sharedCell={sharedCell}
        onAddSecond={onAddSecond}
        otherClueRef={otherClueRef}
        onOtherClue={onOtherClue}
        onDone={onDone}
      />
    </fieldset>
  )
}
