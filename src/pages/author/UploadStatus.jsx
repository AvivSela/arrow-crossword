// @ts-check
// How the picture upload is going, or why it failed. The editor renders one copy, beside the buttons that start
// an upload while a clue form is open.

import { useAuth } from '../../auth/useAuth'
import { useAuthorCopy } from './authorCopy'
import Msg from './Msg'
import { BTN } from './ui'

/** @import { PictureUploadState } from './usePictureUpload' */

/** @param {{ upload: Pick<PictureUploadState, 'uploading' | 'message'> }} props */
export default function UploadStatus({ upload }) {
  const a = useAuthorCopy()
  const { signIn } = useAuth()
  const { uploading, message } = upload
  return (
    <div className="au-upload">
      {/* The disabled Export button points here while a picture uploads. */}
      <p id="au-upload-status" role="status">
        {uploading && a.editor.uploading}
        {message && <Msg m={message} />}
      </p>
      {/* Signing out to sign back in would delete the browser copy of the draft (ADR 0034). */}
      {message?.key === 'imageSession' && (
        <button type="button" onClick={signIn} className={BTN}>
          {a.signIn.button}
        </button>
      )}
    </div>
  )
}
