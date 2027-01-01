// @ts-check
// Sections as ARIA tabs (on /admin) with roving focus; moving with the keyboard also selects. A section is mounted
// when first selected and then kept, so a write started in it is still accounted for after a visit elsewhere.

import { useRef, useState } from 'react'
import { tabAfterKey } from './tabKeys'

/** @typedef {{ id: string, name: string, render: () => import('react').ReactNode }} Tab */

// tabs: [{ id, name, render() }], the first one selected to begin with. dir is the page direction.
/** @param {{ label: string, dir: string, tabs: Tab[] }} props */
export default function Tabs({ label, dir, tabs }) {
  const [selected, setSelected] = useState(0)
  const [opened, setOpened] = useState(() => new Set([0]))
  const buttons = useRef(/** @type {(HTMLButtonElement | null)[]} */ ([]))

  /** @param {number} index */
  function select(index) {
    setSelected(index)
    setOpened((was) => new Set(was).add(index))
  }

  /** @param {import('react').KeyboardEvent} event */
  function onKeyDown(event) {
    // Alt+Left and the like belong to the browser.
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const next = tabAfterKey(event.key, selected, tabs.length, dir)
    if (next === null) return
    event.preventDefault()
    select(next)
    ;/** @type {HTMLButtonElement} */ (buttons.current[next]).focus()
  }

  return (
    <div className="me-tabs">
      <div role="tablist" aria-label={label} className="me-tabs__list">
        {tabs.map((tab, i) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`me-tab-${tab.id}`}
            // @ts-expect-error -- the returned element is ignored. A cast adds parentheses that stay in the build,
            // and a block body changes it too.
            ref={(el) => (buttons.current[i] = el)}
            className="me-tabs__tab"
            aria-selected={i === selected}
            aria-controls={`me-panel-${tab.id}`}
            tabIndex={i === selected ? 0 : -1}
            onClick={() => select(i)}
            onKeyDown={onKeyDown}
          >
            {tab.name}
          </button>
        ))}
      </div>
      {tabs.map((tab, i) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={`me-panel-${tab.id}`}
          aria-labelledby={`me-tab-${tab.id}`}
          className="me-tabs__panel"
          tabIndex={0}
          hidden={i !== selected}
        >
          {opened.has(i) && tab.render()}
        </div>
      ))}
    </div>
  )
}
