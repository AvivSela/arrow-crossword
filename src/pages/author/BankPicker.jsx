// The author's bank clues that fit the selected path, with a search box. Always shown.

import { answerLetters } from '../../boardRender'
import { filterClues } from '../../clueBankRules'
import { useAuthorCopy } from './authorCopy'

export default function BankPicker({ bank, selected, query, onQueryChange, onPick }) {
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
      {len === 0 ? (
        <span className="au-hint">{a.needPath}</span>
      ) : offered.length === 0 ? (
        <span className="au-hint">{a.noneOfLength(len)}</span>
      ) : (
        <ul className="au-options">
          {offered.map((c) => (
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
