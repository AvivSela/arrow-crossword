// @ts-check
import { ZoomControls } from './ZoomControls'

/** @import { SiteCopy } from '../types.js' */

// Pencil toggle and zoom. Props in, no Supabase calls. `top` renders above the button row
// (the player roster) and `children` at the end of it (the session menu).
/**
 * @param {{
 *   t: SiteCopy,
 *   top: import('react').ReactNode,
 *   children: import('react').ReactNode,
 *   solved: boolean,
 *   pencilMode: boolean,
 *   pencilRef: import('react').Ref<HTMLButtonElement>,
 *   onTogglePencil: () => void,
 *   zoom: string,
 *   onZoomStep: (step: number) => void,
 *   onZoomReset: () => void,
 *   keepFocus: (e: import('react').MouseEvent) => void,
 * }} props
 */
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
        <ZoomControls
          labels={s}
          zoom={zoom}
          onStep={onZoomStep}
          onReset={onZoomReset}
          onMouseDown={keepFocus}
          className="sv-zoom"
          levelClassName="sv-zoom-level"
          buttonClassName="sv-btn"
        />
        {children}
      </div>
    </div>
  )
}
