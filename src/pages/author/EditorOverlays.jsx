// What floats over the board editor: the clue dock of the open form, and the toast with the undo offer or why a
// click or move was refused.

import { useState } from 'react'
import ClueDock from './ClueDock'
import UndoToast from './UndoToast'

export default function EditorOverlays({ selection, fieldRef, undoRef, actions, readOnly }) {
  const { sel, selected, formOpen, sheetOpen, undo } = selection
  const [dock, setDock] = useState(null)
  return (
    <>
      {/* Outside the toast's status region, or it would be announced on every selection. */}
      {formOpen && !readOnly && !sheetOpen && (
        <ClueDock
          // A new field to watch.
          key={`${sel}-${Boolean(selected.pictureAt)}`}
          barRef={setDock}
          fieldRef={fieldRef}
          index={sel}
        />
      )}
      <UndoToast
        dock={dock}
        kind={readOnly ? undefined : undo.offered?.kind}
        undoRef={undoRef}
        onUndo={actions.takeBack}
        onDismiss={actions.dismissUndo}
        refusal={actions.refusal}
      />
    </>
  )
}
