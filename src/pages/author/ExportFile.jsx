// @ts-check
import { imageUrl } from '../../boardImages'
import { toIpuz } from '../../ipuz'
import { useAuthorCopy } from './authorCopy'
import { downloadText, ipuzFileName } from './downloadText'
import { BTN_GHOST } from './ui'

// Saves what is on screen as a file, saved or not. `restoring`: a restore is offered, so the screen does not show
// the edits that were found. `uploading`: the file would lack the picture.
/** @param {{ draft: import('../../types.js').Draft, restoring: boolean, uploading: boolean }} props */
export default function ExportFile({ draft, restoring, uploading }) {
  const e = useAuthorCopy().editor
  const blocked = restoring || uploading

  // aria-disabled rather than disabled, so that keyboard users can reach the reason.
  function exportFile() {
    if (blocked) return
    const file = JSON.stringify(toIpuz(draft, { imageUrl }), null, 2)
    // Not a registered type: a JSON one invites a phone to preview the file or to change its extension.
    downloadText(ipuzFileName(draft.title), file, 'application/octet-stream')
  }

  return (
    <div role="group" aria-labelledby="au-file-heading">
      <h2 id="au-file-heading" className="lp-h3">
        {e.fileHeading}
      </h2>
      <div className="au-bar">
        <button
          type="button"
          onClick={exportFile}
          aria-disabled={blocked}
          aria-describedby={restoring ? 'au-export-blocked' : uploading ? 'au-upload-status' : undefined}
          className={BTN_GHOST}
        >
          {e.exportFile}
        </button>
        {restoring && <span id="au-export-blocked">{e.exportBlocked}</span>}
      </div>
      <p className="au-hint">{e.exportHelp}</p>
    </div>
  )
}
