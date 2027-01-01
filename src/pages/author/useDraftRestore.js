// What the draft page does with the browser copy on arrival: offer it, or apply the one an import just wrote.

import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { readLocal, removeConflictCopy } from '../../localDrafts'
import { importArrived, restorableCopy, restoreIsConflict } from './draftState'
import { useNavigateWhileMounted } from './useNavigateWhileMounted'

export function useDraftRestore({ row, serverDraft, readOnly }) {
  const id = row.id
  const navigate = useNavigateWhileMounted()

  // What the import that led here left behind, read once: a refresh or a reload must not repeat it.
  const location = useLocation()
  const [imported] = useState(() => location.state?.imported)
  useEffect(() => {
    if (imported) navigate(location.pathname, { replace: true, state: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only: clear the router state once
  }, [])
  const [notice, setNotice] = useState(() =>
    imported && (imported.pictures.length > 0 || imported.textKept === false) ? imported : null
  )

  // The copy is offered, not applied. Until the author answers, the editor is read-only: an edit would
  // overwrite the copy.
  const [found] = useState(() => (readOnly ? null : restorableCopy(readLocal(id), serverDraft)))
  // The exception: an import's copy. Nothing needs saving.
  const arrived = importArrived(imported, found, row)
  const [restorable, setRestorable] = useState(arrived ? null : found)

  function discard() {
    removeConflictCopy(id)
    setRestorable(null)
  }

  // `halted` is the autosave's stop flag, `holdAt(base)` sets it, `change` takes the restored draft.
  function restore({ halted, holdAt, change }) {
    if (restoreIsConflict(restorable, row, serverDraft)) holdAt(restorable.base)
    if (!halted.current) removeConflictCopy(id)
    change({ ...restorable.draft, id }) // a copy may carry an id typed before the field was fixed
    setRestorable(null)
  }

  return {
    notice,
    dismissNotice: () => setNotice(null),
    restorable,
    initialDraft: arrived ? { ...found.draft, id } : serverDraft,
    discard,
    restore,
  }
}
