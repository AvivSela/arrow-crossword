// The form for the selected placement: clue/answer text, bank status and picker, and path actions.
// Stateless: the editor owns the draft, the selection and the bank-commit state.

import { answerLetters, MAX_CLUES_PER_CELL } from '../../boardRender'
import { filterClues } from '../../clueBankRules'
import { cx } from '../../cx'
import { useAuthorCopy } from './authorCopy'
import Msg from './Msg'
import { BTN_GHOST } from './ui'

function BankPicker({ bank, selected, query, onQueryChange, onPick }) {
  const a = useAuthorCopy().form
  const len = selected.path.length
  const offered =
    len === 0
      ? []
      : filterClues(
          bank.filter((c) => !c.archived_at && answerLetters(c.answer).length === len),
          query
        )
  return (
    <details>
      <summary className="au-summary">{a.pick}</summary>
      <div className="au-picker">
        <input
          type="search"
          aria-label={a.search}
          placeholder={a.searchHint}
          dir="rtl"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          className="au-input"
        />
        {len === 0 ? (
          <span className="au-hint">{a.needPath}</span>
        ) : offered.length === 0 ? (
          <span className="au-hint">{a.noneOfLength(len)}</span>
        ) : (
          <ul className="au-options">
            {offered.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => onPick(c)} dir="rtl" lang="he" className="au-option">
                  {c.clue} · {c.answer}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  )
}

export default function ClueForm({
  selected,
  index,
  sharedCell,
  readOnly,
  inputRef,
  bank,
  onCommitClue,
  committing,
  commitError,
  pickQuery,
  onPickQueryChange,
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
  const textField = (field, ref) => (
    <label className="au-field">
      {clues[field]}
      <input
        ref={ref}
        value={selected.snapshot[field]}
        dir="rtl"
        lang="he"
        placeholder={a[field]}
        onChange={(e) => onEdit(field, e.target.value)}
        onBlur={onCommit}
        onKeyDown={(e) => e.key === 'Enter' && onCommit()}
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
          <BankPicker
            bank={bank}
            selected={selected}
            query={pickQuery}
            onQueryChange={onPickQueryChange}
            onPick={onPick}
          />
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
