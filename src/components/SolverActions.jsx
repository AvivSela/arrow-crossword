import { useEffect, useLayoutEffect, useRef, useState } from 'react'

// The Check / Reveal buttons and their popover, in the sticky clue bar. Props in, no Supabase calls: the page
// owns the handlers that act on the cursor cell or active word. A fragment, so the bar lays the buttons out.
export function SolverActions({ t, solved, hasActive, onCheck, onReveal, othersPresent, keepFocus }) {
  // Open menu: null | 'check' | 'reveal' | { reveal: 'cell' | 'word' } (awaiting confirm)
  const [menu, setMenu] = useState(null)
  const s = t.solver
  const triggers = useRef({})
  const popover = useRef(null)
  const isOpen = menu !== null && !solved && hasActive

  // The popover opens below the whole bar, so it never covers the clue; sideways it is centred on the button
  // that opened it and kept within the bar. Every render: its text, and so its width, can change while open.
  useLayoutEffect(() => {
    if (!isOpen) return
    const place = () => {
      const el = popover.current
      const button = triggers.current[menu === 'check' ? 'check' : 'reveal']
      const centred = button.offsetLeft + (button.offsetWidth - el.offsetWidth) / 2
      const max = el.offsetParent.clientWidth - el.offsetWidth
      el.style.left = `${Math.max(0, Math.min(centred, max))}px`
    }
    place()
    window.addEventListener('resize', place)
    // The overview map comes and goes without a render here, and moves the buttons along their row.
    const observer = new MutationObserver(place)
    observer.observe(popover.current.offsetParent, { childList: true, subtree: true })
    return () => {
      window.removeEventListener('resize', place)
      observer.disconnect()
    }
  })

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
    <>
      {['check', 'reveal'].map((name) => (
        <button
          key={name}
          ref={(el) => (triggers.current[name] = el)}
          type="button"
          onMouseDown={keepFocus}
          onClick={() => setMenu((m) => (m === name ? null : name))}
          disabled={solved || !hasActive}
          aria-expanded={menu === name || (menu?.reveal != null && name === 'reveal')}
          className={`sv-btn sv-cluebar-${name}`}
        >
          {s[name]}
        </button>
      ))}
      {menu && !solved && hasActive && (
        <div
          ref={popover}
          role="group"
          aria-label={menu === 'check' ? s.check : s.reveal}
          className="sv-menu sv-popover"
          dir={t.dir}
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
              <button
                type="button"
                onMouseDown={keepFocus}
                onClick={() => {
                  onCheck('board')
                  setMenu(null)
                }}
                className="sv-btn"
              >
                {s.wholeBoard}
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
    </>
  )
}
