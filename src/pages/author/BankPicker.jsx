// The author's bank clues that fit the selected path (any length before one is drawn), with a search box.

import { fitsPattern } from '../../boardRender'
import { cx } from '../../cx'
import { useAuthorCopy } from './authorCopy'
import { BTN_GHOST } from './ui'

// The answer with the letters that fall on a crossing marked; one that disagrees is struck through.
function Answer({ answer, pattern }) {
  let cell = 0
  const letters = [...answer].map((ch, i) => {
    if (ch === ' ') return ch
    const slot = pattern[cell++]
    if (!slot) return ch
    return (
      <mark key={i} className={cx('au-cross', !fitsPattern([ch], [slot]) && 'au-cross--clash')}>
        {ch}
      </mark>
    )
  })
  return <bdi className="au-option__answer">{letters}</bdi>
}

export default function BankPicker({ combobox, length, onWriteNew }) {
  const a = useAuthorCopy().form
  const { shown, total, clashes, showClashes, empty, listId, optionId, expanded, active } = combobox
  const titleId = `${listId}-title`
  const message = { bank: a.bankEmpty, length: a.noneOfLength(length), query: a.noMatch, clash: a.noFit }[empty]
  const writeNew = [a.writeNew, onWriteNew]
  // An all-clashing list needs no action of its own: the toggle below is it.
  const action = { bank: writeNew, length: writeNew, query: [a.clearSearch, () => combobox.type('')] }[empty]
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
      {action && (
        <button type="button" onClick={action[1]} className={BTN_GHOST}>
          {action[0]}
        </button>
      )}
      {clashes > 0 && (
        <>
          <span className="au-hint">{a.clashCount(clashes)}</span>
          <button
            type="button"
            aria-pressed={showClashes}
            onClick={combobox.toggleClashes}
            className={cx(BTN_GHOST, 'au-toggle')}
          >
            {a.showClashes}
          </button>
        </>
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
        {shown.map(({ entry: c, fits, used }) => (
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
            className={cx('au-option', !fits && 'au-option--clash')}
          >
            <bdi className="au-option__clue">{c.clue}</bdi>
            <Answer answer={c.answer} pattern={combobox.pattern} />
            {used && <span className="au-option__badge">{a.used}</span>}
            {!fits && <span className="au-option__badge">{a.clash}</span>}
          </div>
        ))}
      </div>
    </div>
  )
}
