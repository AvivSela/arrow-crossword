import { useState } from 'react'
import { DEFAULT_ZOOM, ZOOM_LEVELS } from '../zoomLevels'

// Pencil toggle and the Check / Reveal menus. Props in, no Supabase calls: the page owns the
// handlers that act on the cursor cell or active word. `top` renders above the button row
// (the player roster) and `children` at the end of it (the session menu).
export function SolverToolbar({
  t,
  top,
  children,
  solved,
  hasActive,
  pencilMode,
  onTogglePencil,
  onCheck,
  onReveal,
  zoom,
  onZoom,
  keepFocus,
}) {
  // Open menu: null | 'check' | 'reveal' | { reveal: 'cell' | 'word' } (awaiting confirm)
  const [menu, setMenu] = useState(null)
  const s = t.solver

  return (
    <div className="sv-toolbar">
      <div className="sv-toolbar-row">{top}</div>
      <div className="sv-toolbar-row">
        <button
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
        {['check', 'reveal'].map((name) => (
          <button
            key={name}
            type="button"
            onMouseDown={keepFocus}
            onClick={() => setMenu((m) => (m === name ? null : name))}
            disabled={solved || !hasActive}
            aria-expanded={menu === name || (menu?.reveal != null && name === 'reveal')}
            className="sv-btn"
          >
            {s[name]}
          </button>
        ))}
        <div role="group" aria-label={s.zoom} className="sv-zoom">
          <button
            type="button"
            onMouseDown={keepFocus}
            onClick={() => onZoom(-1)}
            disabled={zoom === ZOOM_LEVELS[0]}
            aria-label={s.zoomOut}
            title={s.zoomOut}
            className="sv-btn"
          >
            −
          </button>
          <span className="sv-zoom-level">{s.zoomLevels[zoom]}</span>
          <button
            type="button"
            onMouseDown={keepFocus}
            onClick={() => onZoom(1)}
            disabled={zoom === ZOOM_LEVELS[ZOOM_LEVELS.length - 1]}
            aria-label={s.zoomIn}
            title={s.zoomIn}
            className="sv-btn"
          >
            +
          </button>
          <button
            type="button"
            onMouseDown={keepFocus}
            onClick={() => onZoom(0)}
            disabled={zoom === DEFAULT_ZOOM}
            aria-label={s.zoomReset}
            title={s.zoomReset}
            className="sv-btn"
          >
            ↺
          </button>
        </div>
        {children}
      </div>
      {menu && !solved && hasActive && (
        <div role="group" aria-label={menu === 'check' ? s.check : s.reveal} className="sv-menu sv-popover">
          {menu === 'check' && (
            <>
              <button
                type="button"
                onMouseDown={keepFocus}
                onClick={() => {
                  onCheck('cell')
                  setMenu(null)
                }}
                className="sv-btn"
              >
                {s.cell}
              </button>
              <button
                type="button"
                onMouseDown={keepFocus}
                onClick={() => {
                  onCheck('word')
                  setMenu(null)
                }}
                className="sv-btn"
              >
                {s.word}
              </button>
            </>
          )}
          {menu === 'reveal' && (
            <>
              <button
                type="button"
                onMouseDown={keepFocus}
                onClick={() => setMenu({ reveal: 'cell' })}
                className="sv-btn"
              >
                {s.cell}
              </button>
              <button
                type="button"
                onMouseDown={keepFocus}
                onClick={() => setMenu({ reveal: 'word' })}
                className="sv-btn"
              >
                {s.word}
              </button>
            </>
          )}
          {menu.reveal && (
            <>
              <span>{s.confirmReveal[menu.reveal]}</span>
              <button
                type="button"
                onMouseDown={keepFocus}
                onClick={() => {
                  onReveal(menu.reveal)
                  setMenu(null)
                }}
                className="sv-btn sv-btn--danger"
              >
                {s.revealConfirm}
              </button>
              <button type="button" onMouseDown={keepFocus} onClick={() => setMenu(null)} className="sv-btn">
                {s.cancel}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
