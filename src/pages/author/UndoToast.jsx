// Offers to take back a pick that replaced typed or linked text. It stays until it is used, dismissed or no
// longer applies: no timer. The status region is always mounted, so screen readers announce what appears in it.

import { useAuthorCopy } from './authorCopy'
import { BTN_GHOST } from './ui'

export default function UndoToast({ open, onUndo, onDismiss }) {
  const a = useAuthorCopy().editor
  return (
    <div role="status" className="au-toast">
      {open && (
        <div className="au-toast__box">
          <span>{a.picked}</span>
          <button type="button" onClick={onUndo} className={BTN_GHOST}>
            {a.undo}
          </button>
          <button type="button" onClick={onDismiss} className={BTN_GHOST}>
            {a.dismiss}
          </button>
        </div>
      )}
    </div>
  )
}
