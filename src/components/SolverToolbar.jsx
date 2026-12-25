import { Fragment, useEffect, useRef, useState } from 'react'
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
  pencilRef,
  onTogglePencil,
  onCheck,
  onReveal,
  othersPresent,
  zoom,
  onZoomStep,
  onZoomReset,
  keepFocus,
}) {
  // Open menu: null | 'check' | 'reveal' | { reveal: 'cell' | 'word' } (awaiting confirm)
  const [menu, setMenu] = useState(null)
  const s = t.solver
  const triggers = useRef({})
  const popover = useRef(null)
  const isOpen = menu !== null && !solved && hasActive

  // Escape closes the menu and puts focus back on the button that opened it; a press outside closes it.
  useEffect(() => {
    if (!isOpen) return
    const name = menu === 'check' ? 'check' : 'reveal'
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      setMenu(null)
      triggers.current[name]?.focus()
    }
    const onPointer = (e) => {
      const inside = popover.current?.contains(e.target) || triggers.current[name]?.contains(e.target)
      if (!inside) setMenu(null)
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
    }
  }, [isOpen, menu])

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
        {['check', 'reveal'].map((name) => (
          <button
            key={name}
            ref={(el) => (triggers.current[name] = el)}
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
      {menu && !solved && hasActive && (
        <div
          ref={popover}
          role="group"
          aria-label={menu === 'check' ? s.check : s.reveal}
          className="sv-menu sv-popover"
        >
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
              <span>{(othersPresent ? s.confirmRevealAll : s.confirmReveal)[menu.reveal]}</span>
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
