// @ts-check
// What floats over the board editor: the clue dock of the open form, and the toast with the undo offer or why a
// click or move was refused.

import { useState } from 'react'
import ClueDock from './ClueDock'
import UndoToast from './UndoToast'

/** @import { Placement } from '../../types.js' */
/** @import { EditorActions } from './useEditorActions.js' */
/** @import { EditorFocus } from './useEditorFocus.js' */
/** @import { EditorSelection } from './useEditorSelection.js' */

/**
 * @param {{
 *   selection: EditorSelection,
 *   fieldRef: EditorFocus['refs']['clueInput'],
 *   undoRef: EditorFocus['refs']['undoButton'],
 *   actions: EditorActions,
 *   readOnly: boolean,
 * }} props
 */
export default function EditorOverlays({ selection, fieldRef, undoRef, actions, readOnly }) {
  const { sel, selected, formOpen, sheetOpen, undo } = selection
  const [dock, setDock] = useState(/** @type {HTMLDivElement | null} */ (null))
  return (
    <>
      {/* Outside the toast's status region, or it would be announced on every selection. */}
      {formOpen && !readOnly && !sheetOpen && (
        <ClueDock
          // A new field to watch. An open form has a selected clue, hence the casts.
          key={`${sel}-${Boolean(/** @type {Placement} */ (selected).pictureAt)}`}
          barRef={setDock}
          fieldRef={fieldRef}
          index={/** @type {number} */ (sel)}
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
