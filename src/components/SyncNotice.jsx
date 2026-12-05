// A notice's copy key in `t.solver`.
const TEXT = {
  rejected: 'syncRejected',
  overwritten: 'syncOverwritten',
  finished: 'syncFinished',
  checkFailed: 'checkFailed',
  finishRejected: 'finishRejected',
}

// What could not be saved: a warning while saves are failing, and notices that stay until closed.
export function SyncNotice({ t, warning, notices, onDismiss, keepFocus }) {
  const s = t.solver
  if (!warning && !notices.length) return null
  return (
    <div role="alert" className="sv-warning">
      {warning && (
        <p>
          <span aria-hidden="true">⚠</span> {s.syncError}
        </p>
      )}
      {notices.map((notice) => (
        <p key={notice} className="sv-notice">
          <span>{s[TEXT[notice]]}</span>
          <button type="button" onMouseDown={keepFocus} onClick={() => onDismiss(notice)} className="sv-btn">
            {s.dismiss}
          </button>
        </p>
      ))}
    </div>
  )
}
