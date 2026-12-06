// The author's bank clues that fit the selected path (any length before one is drawn), with a search box.

import { offerClues } from '../../clueBankRules'
import { useAuthorCopy } from './authorCopy'
import { BTN_GHOST } from './ui'

export default function BankPicker({ bank, selected, query, onQueryChange, onPick, onWriteNew }) {
  const a = useAuthorCopy().form
  const length = selected.path.length
  const { shown, total, empty } = offerClues(bank, { length, query })
  const message = { bank: a.bankEmpty, length: a.noneOfLength(length), query: a.noMatch }[empty]
  return (
    <div className="au-picker">
      <span className="au-picker__title">{a.pick}</span>
      <input
        type="search"
        aria-label={a.search}
        placeholder={a.searchHint}
        dir="rtl"
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        className="au-input"
      />
      <span role="status" aria-live="polite" className="au-hint">
        {message ?? a.results(shown.length, total)}
      </span>
      {empty ? (
        <button type="button" onClick={empty === 'query' ? () => onQueryChange('') : onWriteNew} className={BTN_GHOST}>
          {empty === 'query' ? a.clearSearch : a.writeNew}
        </button>
      ) : (
        <ul className="au-options">
          {shown.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => onPick(c)} dir="rtl" lang="he" className="au-option">
                <bdi className="au-option__clue">{c.clue}</bdi>
                <bdi className="au-option__answer">{c.answer}</bdi>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
