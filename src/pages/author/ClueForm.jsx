// The form for the selected placement: clue/answer text, bank status and picker, and path actions.
// The editor owns the draft, the selection and the bank-commit state; only the picker's combobox state
// lives here (the editor keys this form by selection, which resets it).

import { answerLetters, MAX_CLUES_PER_CELL } from '../../boardRender'
import { cx } from '../../cx'
import { useAuthorCopy } from './authorCopy'
import BankPicker from './BankPicker'
import { useBankCombobox } from './useBankCombobox'
import Msg from './Msg'
import { BTN_GHOST } from './ui'

export default function ClueForm({
  selected,
  index,
  sharedCell,
  readOnly,
  inputRef,
  bank,
  pattern,
  usedHere,
  lastUsed,
  onCommitClue,
  committing,
  commitError,
  onEdit,
  onCommit,
  onPick,
  onClearPath,
  onDelete,
  onAddSecond,
  onDone,
}) {
  const { form: a, clues } = useAuthorCopy()
  const letterCount = answerLetters(selected.snapshot.answer).length
  const linked = selected.clueId != null
  const length = selected.path.length
  const combobox = useBankCombobox({ bank: bank ?? [], length, pattern, usedHere, lastUsed, onPick })
  const picking = Boolean(bank && onCommitClue && !readOnly)
  const textField = (field, ref) => (
    <label className="au-field">
      {clues[field]}
      <input
        {...(picking && combobox.inputProps(field))}
        ref={ref}
        value={selected.snapshot[field]}
        dir="rtl"
        lang="he"
        placeholder={a[field]}
        onChange={(e) => {
          onEdit(field, e.target.value)
          combobox.type(e.target.value)
        }}
        onBlur={onCommit}
        onKeyDown={(e) => {
          if (picking && combobox.onKeyDown(e)) return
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
  return (
    <fieldset disabled={readOnly} className="au-fieldset">
      <legend>
        {a.legend(index + 1)}
        {sharedCell.length > 1 && ` · ${a.inCell(sharedCell.indexOf(index) + 1, sharedCell.length)}`} ·{' '}
        <bdi dir="ltr">
          ({selected.clueCellPos.r},{selected.clueCellPos.c})
        </bdi>
      </legend>
      {textField('clue', inputRef)}
      {textField('answer')}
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
          {picking && <BankPicker combobox={combobox} length={length} onWriteNew={() => inputRef.current.focus()} />}
        </>
      )}
      <div className="au-bar">
        {action(a.clearPath, onClearPath)}
        {action(a.deleteClue, onDelete)}
        {sharedCell.length < MAX_CLUES_PER_CELL && action(a.addSecond, onAddSecond)}
        {action(a.done, onDone)}
      </div>
      {sharedCell.length >= MAX_CLUES_PER_CELL && <span className="au-hint">{a.cellFull}</span>}
    </fieldset>
  )
}
