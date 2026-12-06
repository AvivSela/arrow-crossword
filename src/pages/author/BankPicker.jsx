// The author's bank clues that fit the selected path (any length before one is drawn), with a search box.

import { useAuthorCopy } from './authorCopy'
import { BTN_GHOST } from './ui'

export default function BankPicker({ combobox, length, onWriteNew }) {
  const a = useAuthorCopy().form
  const { shown, total, empty, listId, optionId, expanded, active } = combobox
  const titleId = `${listId}-title`
  const message = { bank: a.bankEmpty, length: a.noneOfLength(length), query: a.noMatch }[empty]
  return (
    <div className="au-picker">
      <span id={titleId} className="au-picker__title">
        {a.pick}
      </span>
      <input
        {...combobox.inputProps('search')}
        type="search"
        aria-label={a.search}
        placeholder={a.searchHint}
        dir="rtl"
        value={combobox.query}
        onChange={(e) => combobox.type(e.target.value)}
        onKeyDown={combobox.onKeyDown}
        className="au-input"
      />
      <span role="status" aria-live="polite" className="au-hint">
        {message ?? a.results(shown.length, total)}
      </span>
      {empty && (
        <button type="button" onClick={empty === 'query' ? () => combobox.type('') : onWriteNew} className={BTN_GHOST}>
          {empty === 'query' ? a.clearSearch : a.writeNew}
        </button>
      )}
      {/* Pressing the mouse here must not blur the input: a blur would commit half-typed text to the bank. */}
      <div
        id={listId}
        role="listbox"
        tabIndex={-1}
        aria-labelledby={titleId}
        hidden={!expanded}
        onMouseDown={(e) => e.preventDefault()}
        className="au-options"
      >
        {shown.map((c) => (
          <div
            key={c.id}
            id={optionId(c.id)}
            role="option"
            tabIndex={-1}
            aria-selected={c.id === active?.id}
            onClick={() => combobox.pick(c)}
            onKeyDown={combobox.onKeyDown}
            dir="rtl"
            lang="he"
            className="au-option"
          >
            <bdi className="au-option__clue">{c.clue}</bdi>
            <bdi className="au-option__answer">{c.answer}</bdi>
          </div>
        ))}
      </div>
    </div>
  )
}
