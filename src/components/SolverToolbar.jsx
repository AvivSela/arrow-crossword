import { Fragment } from 'react'
import { DEFAULT_ZOOM, ZOOM_LEVELS } from '../zoomLevels'

// Pencil toggle and zoom. Props in, no Supabase calls. `top` renders above the button row
// (the player roster) and `children` at the end of it (the session menu).
export function SolverToolbar({
  t,
  top,
  children,
  solved,
  pencilMode,
  pencilRef,
  onTogglePencil,
  zoom,
  onZoomStep,
  onZoomReset,
  keepFocus,
}) {
  const s = t.solver

  return (
    <div className="sv-toolbar">
      <div className="sv-toolbar-row">{top}</div>
      <div className="sv-toolbar-row">
        <button
          ref={pencilRef}
          type="button"
          onMouseDown={keepFocus}
          onClick={onTogglePencil}
          disabled={solved}
          aria-pressed={pencilMode}
          title={s.pencilTitle}
          className="sv-btn"
        >
          ✎ {s.pencil}
        </button>
        <div role="group" aria-label={s.zoom} className="sv-zoom">
          {[
            { key: 'out', glyph: '−', label: s.zoomOut, run: () => onZoomStep(-1), off: zoom === ZOOM_LEVELS[0] },
            { key: 'in', glyph: '+', label: s.zoomIn, run: () => onZoomStep(1), off: zoom === ZOOM_LEVELS.at(-1) },
            { key: 'reset', glyph: '↺', label: s.zoomReset, run: onZoomReset, off: zoom === DEFAULT_ZOOM },
          ].map(({ key, glyph, label, run, off }, i) => (
            <Fragment key={key}>
              {i === 1 && <span className="sv-zoom-level">{s.zoomLevels[zoom]}</span>}
              <button
                type="button"
                onMouseDown={keepFocus}
                // aria-disabled, not disabled: a button that reaches its limit must not drop keyboard focus.
                onClick={off ? undefined : run}
                aria-disabled={off}
                aria-label={label}
                title={label}
                className="sv-btn"
              >
                {glyph}
              </button>
            </Fragment>
          ))}
        </div>
        {children}
      </div>
    </div>
  )
}
