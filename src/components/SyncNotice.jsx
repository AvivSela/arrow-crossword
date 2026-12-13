import { useState } from 'react'

// A notice's copy key in `t.solver`.
const TEXT = {
  rejected: 'syncRejected',
  overwritten: 'syncOverwritten',
  finished: 'syncFinished',
  checkFailed: 'checkFailed',
  finishRejected: 'finishRejected',
}

// What could not be saved: a warning while saves are failing, and notices that stay until closed.
// A hidden status says once that everything is saved when the warning goes away.
export function SyncNotice({ t, warning, throttled, notices, onDismiss, keepFocus }) {
  const s = t.solver
  const [wasWarned, setWasWarned] = useState(false)
  const [saved, setSaved] = useState(false)
  if (warning !== wasWarned) {
    setWasWarned(warning)
    setSaved(wasWarned && !warning)
  }
  return (
    <>
      <p role="status" className="lp-sr">
        {saved && notices.length === 0 ? s.syncSaved : ''}
      </p>
      {(warning || notices.length > 0) && (
        <div role="alert" className="sv-warning">
          {warning && (
            <p>
              <span aria-hidden="true">⚠</span> {throttled ? s.syncThrottled : s.syncError}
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
      )}
    </>
  )
}
