// @ts-check
// The author's bank clues that fit the selected path (any length before one is drawn), with a search box.

import { useRef } from 'react'
import { imageUrl } from '../../boardImages'
import { normalizeLetter } from '../../boardRender'
import { cx } from '../../cx'
import { keepFocus } from '../../useSolverCursor'
import { useAuthorCopy } from './authorCopy'
import { BTN_GHOST } from './ui'

/** @import { BankCombobox } from './useBankCombobox' */

// The answer with the letters that fall on a crossing marked; one that disagrees is struck through.
/** @param {{ answer: string, pattern: (string | null)[] }} props */
function Answer({ answer, pattern }) {
  let cell = 0
  const letters = [...answer].map((ch, i) => {
    if (ch === ' ') return ch
    const slot = pattern[cell++]
    if (!slot) return ch
    return (
      <mark key={i} className={cx('au-cross', normalizeLetter(ch) !== slot && 'au-cross--clash')}>
        {ch}
      </mark>
    )
  })
  return <bdi className="au-option__answer">{letters}</bdi>
}

// keepFocus below: pressing the mouse on the list or its buttons leaves focus in the input the author is typing in.
/**
 * @param {{
 *   combobox: BankCombobox,
 *   length: number,
 *   pattern: (string | null)[],
 *   onWriteNew: () => void,
 * }} props
 */
export default function BankPicker({ combobox, length, pattern, onWriteNew }) {
  const a = useAuthorCopy().form
  const { shown, total, clashes, showClashes, empty, listId, optionId, expanded, active } = combobox
  const titleId = `${listId}-title`
  const search = useRef(/** @type {HTMLInputElement | null} */ (null))
  // A null `empty` looks up nothing.
  const message = { bank: a.bankEmpty, length: a.noneOfLength(length), query: a.noMatch, clash: a.noFit }[
    /** @type {'bank' | 'length' | 'query' | 'clash'} */ (empty)
  ]
  // When everything clashes the toggle below is the action, unless a search is what left only clashes.
  const canClear = empty === 'query' || (empty === 'clash' && combobox.query !== '')
  const canWrite = empty === 'bank' || empty === 'length'
  // The button goes away once used. If it held focus (keyboard use), keep focus in the picker: a removed
  // element fires no blur here, so leaving afterwards would not save.
  const clearSearch = (/** @type {import('react').MouseEvent} */ e) => {
    if (document.activeElement === e.currentTarget) /** @type {HTMLInputElement} */ (search.current).focus()
    combobox.type('')
  }
  return (
    <div className="au-picker">
      <span id={titleId} className="au-picker__title">
        {a.pick}
      </span>
      <input
        {...combobox.inputProps('search')}
        ref={search}
        type="search"
        aria-label={a.search}
        placeholder={a.searchHint}
        dir="rtl"
        value={combobox.query}
        onChange={(e) => combobox.type(e.target.value)}
        onKeyDown={combobox.onKeyDown}
        className="au-input"
      />
      <div role="status" aria-live="polite" className="au-hint">
        <div>{message ?? a.results(shown.length, total)}</div>
        {clashes > 0 && <div>{a.clashCount(clashes)}</div>}
      </div>
      {(canClear || canWrite) && (
        <button
          type="button"
          onMouseDown={keepFocus}
          onClick={canClear ? clearSearch : onWriteNew}
          className={BTN_GHOST}
        >
          {canClear ? a.clearSearch : a.writeNew}
        </button>
      )}
      {clashes > 0 && (
        <button
          type="button"
          aria-pressed={showClashes}
          onMouseDown={keepFocus}
          onClick={combobox.toggleClashes}
          className={cx(BTN_GHOST, 'au-toggle')}
        >
          {a.showClashes}
        </button>
      )}
      <div
        id={listId}
        role="listbox"
        tabIndex={-1}
        aria-labelledby={titleId}
        hidden={!expanded}
        onMouseDown={keepFocus}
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
            {c.image ? (
              <img className="au-thumb" src={imageUrl(c.image)} alt={c.clue || a.pictureOption} />
            ) : (
              <bdi className="au-option__clue">{c.clue}</bdi>
            )}
            <Answer answer={c.answer} pattern={pattern} />
            {used && <span className="lp-badge">{a.used}</span>}
            {!fits && <span className="lp-badge">{a.clash}</span>}
          </div>
        ))}
      </div>
    </div>
  )
}
