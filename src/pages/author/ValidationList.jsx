import { useAuthorCopy } from './authorCopy'

// The messages come from validateBoard.js and stay in English, so each list is marked as English.
function Issues({ items, className }) {
  return (
    <ul className={className} dir="ltr" lang="en">
      {items.map((e, i) => (
        <li key={i}>
          [{e.rule}]{e.placementId ? ` ${e.placementId}:` : ''} {e.message}
        </li>
      ))}
    </ul>
  )
}

export default function ValidationList({ errors, warnings }) {
  const a = useAuthorCopy().editor
  return (
    <div>
      <strong>{a.errorCount(errors.length)}</strong>
      <Issues items={errors} className="au-issues au-issues--error" />
      {warnings.length > 0 && <Issues items={warnings} className="au-issues" />}
    </div>
  )
}
