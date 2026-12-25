import { Fragment, useId, useLayoutEffect, useRef, useState } from 'react'

// A notice's copy key in `t.solver`.
const TEXT = {
  rejected: 'syncRejected',
  overwritten: 'syncOverwritten',
  finished: 'syncFinished',
  checkFailed: 'checkFailed',
  finishRejected: 'finishRejected',
}

// How many lost letters are named before the rest are only counted.
const LISTED = 3

// Which letters a friend's change replaced, and where; `onGoTo` puts the cursor there.
function LostList({ s, lost, onGoTo, keepFocus }) {
  const id = useId()
  const more = lost.length - LISTED
  return (
    <ul className="sv-lost">
      {lost.slice(-LISTED).map(({ key, letter, pencil }) => {
        const [row, col] = key.split(',').map((n) => Number(n) + 1)
        return (
          <li key={key}>
            <span id={`${id}-${key}`}>{s.lostLetter(letter, pencil, row, col)}</span>
            {onGoTo && (
              <button
                type="button"
                aria-describedby={`${id}-${key}`}
                onMouseDown={keepFocus}
                onClick={() => onGoTo(key)}
                className="sv-btn"
              >
                {s.goToCell}
              </button>
            )}
          </li>
        )
      })}
      {more > 0 && <li>{s.lostMore(more)}</li>}
    </ul>
  )
}

// The strip hangs over the top of the grid. While it would hide the cursor's square, it moves below that square.
function useClearOfCursor() {
  const ref = useRef(null)
  // Every render: the cursor, the text and the clue bar's height can all change.
  useLayoutEffect(() => {
    const box = ref.current
    if (!box) return
    const place = () => {
      box.style.marginTop = ''
      const cell = document.querySelector('.sv-grid .is-cursor')?.getBoundingClientRect()
      if (!cell) return
      const { top, bottom } = box.getBoundingClientRect()
      if (cell.bottom > top && cell.top < bottom) box.style.marginTop = `${cell.bottom - top + 4}px`
    }
    place()
    window.addEventListener('scroll', place, { passive: true })
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', place)
      window.removeEventListener('resize', place)
    }
  })
  return ref
}

// What could not be saved: a warning while saves are failing, and notices that stay until closed.
// A hidden status says once that everything is saved when the warning goes away.
export function SyncNotice({ t, warning, throttled, notices, lost, onDismiss, onGoTo, solved, keepFocus }) {
  const s = t.solver
  const [wasWarned, setWasWarned] = useState(false)
  const [saved, setSaved] = useState(false)
  const box = useClearOfCursor()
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
        <div ref={box} role="alert" className="sv-warning" dir={t.dir}>
          {warning && (
            <p>
              <span aria-hidden="true">⚠</span> {throttled ? s.syncThrottled : s.syncError}
            </p>
          )}
          {notices.map((notice) => (
            <Fragment key={notice}>
              <p className="sv-notice">
                <span>{notice === 'overwritten' && lost.length > 1 ? s.syncOverwrittenMany : s[TEXT[notice]]}</span>
                <button type="button" onMouseDown={keepFocus} onClick={() => onDismiss(notice)} className="sv-btn">
                  {s.dismiss}
                </button>
              </p>
              {notice === 'overwritten' && (
                <LostList s={s} lost={lost} onGoTo={solved ? undefined : onGoTo} keepFocus={keepFocus} />
              )}
            </Fragment>
          ))}
        </div>
      )}
    </>
  )
}
