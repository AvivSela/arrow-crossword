// The form for the selected placement: clue/answer text, bank status and picker, and path actions.
// Stateless: the editor owns the draft, the selection and the bank-commit state.

import { MAX_CLUES_PER_CELL } from '../../boardRender'
import { filterClues } from '../../clueBankRules'
import { BORDER, BUTTON, COLORS, INPUT } from './editorStyles'

function BankPicker({ bank, selected, query, onQueryChange, onPick }) {
  const len = selected.path.length
  const offered =
    len === 0
      ? []
      : filterClues(
          bank.filter((c) => !c.archived_at && [...c.answer].length === len),
          query
        )
  return (
    <details>
      <summary style={{ cursor: 'pointer', fontSize: 13 }}>Pick from my clues</summary>
      <input
        type="search"
        aria-label="Search my clues"
        placeholder="search"
        dir="rtl"
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        style={{ ...INPUT, width: '100%', margin: '6px 0' }}
      />
      {len === 0 ? (
        <span style={{ fontSize: 12, color: '#555' }}>Draw the answer path first: clues are offered by length.</span>
      ) : offered.length === 0 ? (
        <span style={{ fontSize: 12, color: '#555' }}>No clues with {len} letters.</span>
      ) : (
        <ul
          style={{
            listStyle: 'none',
            margin: 0,
            padding: 0,
            maxHeight: 160,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          {offered.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => onPick(c)}
                dir="rtl"
                style={{ ...BUTTON, width: '100%', textAlign: 'start' }}
              >
                {c.clue} · {c.answer}
              </button>
            </li>
          ))}
        </ul>
      )}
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
  const letterCount = [...selected.snapshot.answer.replace(/\s/g, '')].length
  const textField = (field, placeholder, ref) => (
    <input
      ref={ref}
      value={selected.snapshot[field]}
      dir="rtl"
      lang="he"
      placeholder={placeholder}
      onChange={(e) => onEdit(field, e.target.value)}
      onBlur={onCommit}
      onKeyDown={(e) => e.key === 'Enter' && onCommit()}
      style={INPUT}
    />
  )
  return (
    <fieldset
      disabled={readOnly}
      style={{ border: BORDER, borderRadius: 6, display: 'flex', flexDirection: 'column', gap: 8 }}
    >
      <legend>
        Clue p{index + 1}
        {sharedCell.length > 1 && ` · ${sharedCell.indexOf(index) + 1} of ${sharedCell.length} in cell`} · (
        {selected.clueCellPos.r},{selected.clueCellPos.c})
      </legend>
      {textField('clue', 'clue', inputRef)}
      {textField('answer', 'answer')}
      <span style={{ fontSize: 13, color: letterCount === selected.path.length ? '#2a7a2a' : '#b00020' }}>
        {letterCount} letters / {selected.path.length} path cells
      </span>
      {bank && onCommitClue && (
        <>
          <span role="status" style={{ fontSize: 13, color: selected.clueId != null ? '#2a7a2a' : COLORS.needsPath }}>
            {committing && selected.clueId == null
              ? 'Saving to bank…'
              : selected.clueId != null
                ? 'from bank'
                : 'not saved to bank'}
          </span>
          {commitError && (
            <span role="alert" style={{ fontSize: 13, color: '#b00020' }}>
              {commitError}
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
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" onClick={onClearPath} style={BUTTON}>
          Clear path
        </button>
        <button type="button" onClick={onDelete} style={BUTTON}>
          Delete clue
        </button>
        {sharedCell.length < MAX_CLUES_PER_CELL && (
          <button type="button" onClick={onAddSecond} style={BUTTON}>
            Add second clue here
          </button>
        )}
        <button type="button" onClick={onDone} style={BUTTON}>
          Done
        </button>
      </div>
      {sharedCell.length >= MAX_CLUES_PER_CELL && (
        <span style={{ fontSize: 12, color: '#555' }}>
          This cell holds two clues (the maximum). Click a half of the cell to switch between them.
        </span>
      )}
    </fieldset>
  )
}
