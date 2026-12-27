import { MAX_ANSWER_LENGTH } from '../../clueBankRules'
import { answerLetters, MAX_CLUES_PER_CELL } from '../../boardRender'
import { useAuthorCopy } from './authorCopy'
import { clashOf, clashText, clueName } from './crossings'

// What an issue's wording may mention, read from the placement it is about.
function details(p) {
  return {
    letters: answerLetters(p?.snapshot?.answer ?? '').length,
    cells: p?.path?.length ?? 0,
    noPath: p != null && !(p.path?.length > 0),
    maxAnswer: MAX_ANSWER_LENGTH,
    maxPerCell: MAX_CLUES_PER_CELL,
  }
}

// Each issue in plain words, with the clue it is about: no rule code, no placement id. A clue's issue is
// a button that shows that clue on the grid, at the clashing cell when there is one.
function Issues({ items, placements, onSelect, className }) {
  const a = useAuthorCopy()
  return (
    <ul className={className}>
      {items.map((e, i) => {
        const at = e.placementId == null ? -1 : placements.findIndex((p, j) => (p?.id ?? `#${j}`) === e.placementId)
        // A rule without wording would show the validator's English message; the copy test keeps that from happening.
        const clash = clashOf(e, placements)
        const text = clash
          ? clashText(a.issues, placements, ...clash.sides)
          : (a.issues.rules[e.rule]?.(details(placements[at])) ?? e.message)
        const fallback = a.issues.rules[e.rule] == null
        const body = fallback ? (
          <bdi dir="ltr" lang="en">
            {text}
          </bdi>
        ) : (
          text
        )
        if (at < 0) return <li key={i}>{body}</li>
        const who = clueName(a.issues, placements, at)
        return (
          <li key={i}>
            <button type="button" className="au-issue" onClick={() => onSelect(at, clash?.cell)}>
              <bdi>{who}</bdi>: {body}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

export default function ValidationList({ errors, warnings, placements, onSelect }) {
  const a = useAuthorCopy().editor
  return (
    <div>
      <strong>{a.errorCount(errors.length)}</strong>
      <Issues items={errors} placements={placements} onSelect={onSelect} className="au-issues au-issues--error" />
      {warnings.length > 0 && (
        <Issues items={warnings} placements={placements} onSelect={onSelect} className="au-issues" />
      )}
    </div>
  )
}
