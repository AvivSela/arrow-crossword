// The form for the selected placement: its definition (text or picture) and answer, bank status and picker,
// and path actions.
// The editor owns the draft, the selection and the bank-commit state; only the picker's combobox state
// lives here (the editor keys this form by selection, which resets it). On phones the picker moves into a
// sheet and the two fields are plain inputs.

import { useEffect, useId, useRef } from 'react'
import { answerLetters, MAX_CLUES_PER_CELL } from '../../boardRender'
import { cx } from '../../cx'
import { useAuthorCopy } from './authorCopy'
import BankPicker from './BankPicker'
import { clashText } from './crossings'
import { useBankCombobox } from './useBankCombobox'
import Msg from './Msg'
import PickerSheet from './PickerSheet'
import PictureFields from './PictureFields'
import { BTN_GHOST } from './ui'

const EMPTY_BANK = []

export default function ClueForm({
  selected,
  index,
  sharedCell,
  uploading,
  uploadStatus,
  pictureMissing,
  onChoosePicture,
  onRemovePicture,
  canMovePicture,
  onMovePicture,
  readOnly,
  inputRef,
  bank,
  pattern,
  usedHere,
  clashes,
  placements,
  lastUsed,
  onCommitClue,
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
  onDone,
  phone,
  sheetOpen,
  onSheetOpen,
  onSheetClose,
}) {
  const { form: a, clues, issues } = useAuthorCopy()
  // What is wrong with the answer, from this clue's side of each clash.
  const problems = clashes.flatMap(({ sides }) => {
    const mine = sides.findIndex((side) => side.index === index)
    return mine < 0 ? [] : [clashText(issues, placements, sides[mine], sides[1 - mine])]
  })
  const problemsId = useId()
  const onPicture = Boolean(selected.pictureAt)
  const letterCount = answerLetters(selected.snapshot.answer).length
  // A link whose bank entry was not read has no text to show, so it is not reported as "from bank".
  const linked = selected.clueId != null && selected.snapshot.answer !== ''
  const length = selected.path.length
  const dialog = useRef(null)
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
  // The fields and the picker are one area: the pair is saved when focus leaves all of it, so that moving around
  // inside it does not save half-typed text.
  const area = useRef(null)
  const holdsFocus = useRef(false)
  const leaveArea = () => {
    holdsFocus.current = false
    onCommit()
  }
  // A focused element that a render removes (the picker, when the layout switches) fires no blur here.
  useEffect(() => {
    if (holdsFocus.current && !area.current.contains(document.activeElement)) leaveArea()
  })
  const picking = Boolean(bank && onCommitClue && !readOnly)
  const suggesting = picking && !phone
  const textField = (field) => (
    <label className="au-field">
      {clues[field]}
      <input
        {...(suggesting && combobox.inputProps(field))}
        ref={field === 'clue' ? inputRef : undefined}
        value={selected.snapshot[field]}
        dir="rtl"
        lang="he"
        placeholder={a[field]}
        aria-describedby={field === 'answer' && problems.length > 0 ? problemsId : undefined}
        onChange={(e) => {
          onEdit(field, e.target.value)
          if (suggesting) combobox.type(e.target.value)
        }}
        onKeyDown={(e) => {
          if (suggesting && combobox.onKeyDown(e)) return
          if (e.key === 'Enter') onCommit()
        }}
        className="au-input au-input--board"
      />
    </label>
  )
  const action = (label, onClick) => (
    <button type="button" onClick={onClick} className={BTN_GHOST}>
      {label}
    </button>
  )
  // One of the two kinds of definition; pressing the other one changes it.
  const kind = (label, pressed, onClick) => (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={!pressed && !onClick}
      onClick={pressed ? undefined : onClick}
      className={cx(BTN_GHOST, 'au-toggle')}
    >
      {label}
    </button>
  )
  const writeNew = () => {
    dialog.current?.close() // first: closing hands focus back to whatever opened the sheet
    inputRef.current.focus()
  }
  const list = <BankPicker combobox={combobox} length={length} pattern={pattern} onWriteNew={writeNew} />
  const sheet = (
    <>
      {/* Focused by hand: iOS Safari does not focus a tapped button, and focus has to stay in the area. */}
      <button
        type="button"
        onMouseDown={(e) => {
          e.preventDefault()
          e.currentTarget.focus()
        }}
        onClick={onSheetOpen}
        className={BTN_GHOST}
      >
        {a.pick}
      </button>
      {sheetOpen && (
        <PickerSheet
          dialogRef={dialog}
          onClose={() => {
            combobox.type('')
            onSheetClose()
          }}
        >
          {list}
        </PickerSheet>
      )}
    </>
  )
  return (
    <fieldset disabled={readOnly} className="au-fieldset">
      <legend>
        {a.legend(index + 1)}
        {sharedCell.length > 1 && ` · ${a.inCell(sharedCell.indexOf(index) + 1, sharedCell.length)}`} ·{' '}
        <bdi dir="ltr">
          ({selected.clueCellPos.r},{selected.clueCellPos.c})
        </bdi>
      </legend>
      {/* Pressing anything here but an input must not move focus out of the area. */}
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- it only keeps focus where it is */}
      <div
        ref={area}
        className="au-contents"
        onMouseDown={(e) => e.target.tagName !== 'INPUT' && e.preventDefault()}
        onFocus={() => (holdsFocus.current = true)}
        onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && leaveArea()}
      >
        {(onChoosePicture || onPicture) && (
          <div className="au-bar" role="group" aria-label={a.definition}>
            {kind(a.kindText, !onPicture, onRemovePicture)}
            {kind(a.kindPicture, onPicture, onChoosePicture)}
          </div>
        )}
        {!onPicture && uploadStatus}
        {onPicture ? (
          <PictureFields
            placement={selected}
            uploading={uploading}
            uploadStatus={uploadStatus}
            missing={pictureMissing}
            canMove={canMovePicture}
            onMove={onMovePicture}
            onReplace={onChoosePicture}
            onDescribe={(text) => onEdit('clue', text)}
            onEnter={onCommit}
          />
        ) : (
          textField('clue')
        )}
        {textField('answer')}
        {problems.length > 0 && (
          <span id={problemsId} className="au-error">
            {problems.map((text) => (
              <span key={text} className="au-problem">
                {text}
              </span>
            ))}
          </span>
        )}
        <span className={cx('au-state', letterCount === selected.path.length ? 'au-state--ok' : 'au-state--bad')}>
          {a.letters(letterCount, selected.path.length)}
        </span>
        {bank && onCommitClue && (
          <>
            <span role="status" className={cx('au-state', linked && 'au-state--ok')}>
              {committing && !linked ? a.saving : linked ? a.fromBank : a.notSaved}
            </span>
            {commitError && (
              <span role="alert" className="au-error">
                <Msg m={commitError} />
              </span>
            )}
            {picking && (phone ? sheet : list)}
          </>
        )}
      </div>
      <div className="au-bar">
        {action(a.clearPath, onClearPath)}
        {finished && (
          <button
            type="button"
            aria-pressed={extending}
            onClick={onToggleExtend}
            className={cx(BTN_GHOST, 'au-toggle')}
          >
            {a.extendPath}
          </button>
        )}
        {action(a.deleteClue, onDelete)}
        {!onPicture && sharedCell.length < MAX_CLUES_PER_CELL && action(a.addSecond, onAddSecond)}
        {action(a.done, onDone)}
      </div>
      {sharedCell.length >= MAX_CLUES_PER_CELL && <span className="au-hint">{a.cellFull}</span>}
    </fieldset>
  )
}
