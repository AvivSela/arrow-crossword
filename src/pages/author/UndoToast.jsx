// The messages at the bottom of the editor. The offer to take back the last undoable edit (a pick that replaced typed
// or linked text, an added, deleted or moved clue) stays until it is used, dismissed or no longer applies: no timer. `refusal` (a
// message, see messages.js) says why an edit was not made; it has no buttons and lets taps through. The status region
// is always mounted, so screen readers announce what appears in it, and not atomic, so a refusal does not re-read the
// offer. The focused control is kept from under the offer, and from under `dock`, the bar below it (useClearOfBar.js).

import { useState } from 'react'
import { useAuthorCopy } from './authorCopy'
import Msg from './Msg'
import { useClearOfBar } from './useClearOfBar'
import { BTN_GHOST } from './ui'

export default function UndoToast({ kind, undoRef, onUndo, onDismiss, refusal, dock }) {
  const a = useAuthorCopy().editor
  // Only the offer: a refusal lets taps through.
  const [offer, setOffer] = useState(null)
  // The offer sits above the dock, so it clears both.
  useClearOfBar(offer ?? dock, 'bottom', offer ? kind : null, dock)
  return (
    <div role="status" aria-atomic="false" className="au-toast">
      {refusal && (
        <div className="au-toast__box au-toast__box--note">
          <span>
            <Msg m={refusal} />
          </span>
        </div>
      )}
      {kind && (
        <div ref={setOffer} className="au-toast__box">
          <span>{a.undoable[kind]}</span>
          <button ref={undoRef} type="button" onClick={onUndo} className={BTN_GHOST}>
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
