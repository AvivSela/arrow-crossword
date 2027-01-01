// What the board editor does as a picture upload moves on: the page hears whether one is in progress, and a failure
// is dropped when another clue is selected.

import { useEffect, useRef } from 'react'

export function useUploadReports({ uploading, setMessage }, sel, onUploading) {
  useEffect(() => onUploading?.(uploading), [uploading, onUploading])

  // A failure belongs to the clue it was shown beside.
  const lastSel = useRef(sel)
  useEffect(() => {
    if (lastSel.current !== sel && lastSel.current !== null) setMessage(null)
    lastSel.current = sel
  }, [sel, setMessage])
}
