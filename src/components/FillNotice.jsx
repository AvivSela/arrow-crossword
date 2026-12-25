// Why a full board is not solved, in the sticky clue bar so it is seen wherever the page is scrolled. The line is
// always mounted, so screen readers announce the text when it appears. `onCheck` adds the button that finds the
// mistake, outside the live region.
export function FillNotice({ t, text, onCheck, keepFocus }) {
  return (
    <div className="sv-fill" dir={t.dir}>
      <p role="status" className="sv-fill-text">
        {text}
      </p>
      {onCheck && (
        <button type="button" onMouseDown={keepFocus} onClick={onCheck} className="sv-btn sv-fill-check">
          {t.solver.checkBoard}
        </button>
      )}
    </div>
  )
}
