import { useState } from 'react'

// Pencil toggle and the Check / Reveal menus. Props in, no Supabase calls: the page owns the
// handlers that act on the cursor cell or active word. `top` renders above the button row
// (the player roster) and `children` at the end of it (the session menu).
export function SolverToolbar({
  top,
  children,
  solved,
  hasActive,
  pencilMode,
  onTogglePencil,
  onCheck,
  onReveal,
  keepFocus,
}) {
  // Open menu: null | 'check' | 'reveal' | { reveal: 'cell' | 'word' } (awaiting confirm)
  const [menu, setMenu] = useState(null)

  return (
    <div className="sv-toolbar" dir="rtl">
      <div className="sv-toolbar-row">{top}</div>
      <div className="sv-toolbar-row">
        <button
          type="button"
          onMouseDown={keepFocus}
          onClick={onTogglePencil}
          disabled={solved}
          aria-pressed={pencilMode}
          title="Pencil mode (Alt+P)"
          className="sv-btn"
        >
          ✎ עיפרון
        </button>
        {[
          ['check', 'בדיקה'],
          ['reveal', 'חשיפה'],
        ].map(([name, label]) => (
          <button
            key={name}
            type="button"
            onMouseDown={keepFocus}
            onClick={() => setMenu((m) => (m === name ? null : name))}
            disabled={solved || !hasActive}
            aria-expanded={menu === name || (menu?.reveal != null && name === 'reveal')}
            className="sv-btn"
          >
            {label}
          </button>
        ))}
        {children}
      </div>
      {menu && !solved && hasActive && (
        <div role="group" aria-label={menu === 'check' ? 'בדיקה' : 'חשיפה'} className="sv-menu sv-popover">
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
                תא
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
                מילה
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
                תא
              </button>
              <button
                type="button"
                onMouseDown={keepFocus}
                onClick={() => setMenu({ reveal: 'word' })}
                className="sv-btn"
              >
                מילה
              </button>
            </>
          )}
          {menu.reveal && (
            <>
              <span>לחשוף {menu.reveal === 'cell' ? 'את התא' : 'את המילה'}?</span>
              <button
                type="button"
                onMouseDown={keepFocus}
                onClick={() => {
                  onReveal(menu.reveal)
                  setMenu(null)
                }}
                className="sv-btn sv-btn--danger"
              >
                חשוף
              </button>
              <button type="button" onMouseDown={keepFocus} onClick={() => setMenu(null)} className="sv-btn">
                ביטול
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
